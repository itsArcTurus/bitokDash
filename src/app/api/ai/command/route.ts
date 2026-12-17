import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { aiSettings, bits, users, associationMemberships } from "@/db/schema";
import { getAuthedContextWithPerms, jsonErr, jsonOk } from "@/lib/api-helpers";

const CommandSchema = z.object({
  query: z.string().trim().min(2).max(1000),
});

export interface AiCommandResponse {
  intent: "create_meeting" | "create_project" | "create_task" | "navigate";
  confidence: "llm" | "heuristic";
  summary: string;
  data: {
    title?: string;
    goal?: string;
    bitId?: string | null;
    bitName?: string | null;
    assigneeId?: string | null;
    assigneeName?: string | null;
    priority?: "low" | "normal" | "high";
    location?: string;
    startsAtHint?: string;
    path?: string;
    missingFields?: string[];
  };
}

function heuristicParse(
  query: string,
  assocBits: Array<{ id: string; name: string }>,
  assocMembers: Array<{ id: string; fullName: string }>
): AiCommandResponse {
  const q = query.trim();
  const matchedBit = assocBits.find((b) =>
    q.toLowerCase().includes(b.name.toLowerCase())
  );
  const matchedMember = assocMembers.find((m) =>
    q.includes(m.fullName)
  );

  if (/جلسه|میتینگ|meeting|نشست/i.test(q)) {
    const missing: string[] = [];
    if (!/ساعت|\d{1,2}[:.]\d{2}/.test(q)) missing.push("ساعت دقیق جلسه");
    if (!/امروز|فردا|شنبه|یکشنبه|دوشنبه|سه‌شنبه|چهارشنبه|پنج‌شنبه|جمعه|\d+\/\d+/.test(q)) {
      missing.push("تاریخ برگزاری");
    }
    return {
      intent: "create_meeting",
      confidence: "heuristic",
      summary: "تشخیص: ثبت جلسه جدید",
      data: {
        title: q.replace(/^(جلسه|ست کردن جلسه|ساخت جلسه)\s*/i, "").trim() || "جلسه هماهنگی",
        bitId: matchedBit?.id ?? null,
        bitName: matchedBit?.name ?? null,
        startsAtHint: q,
        missingFields: missing,
      },
    };
  }

  if (/رویداد|پروژه|مسابقه|برگزار|کمپین|ایونت|کارگاه|سمینار|بوت‌کمپ|جشنواره|نمایشگاه|هکاتون|کارهای اصلی|زیرتسک|چند مرحله/i.test(q) || q.split(/[،,\n]/).length >= 3) {
    return {
      intent: "create_project",
      confidence: "heuristic",
      summary: "تشخیص: ساخت رویداد / پروژه چندمرحله‌ای با هوش مصنوعی",
      data: {
        goal: q,
        bitId: matchedBit?.id ?? null,
        bitName: matchedBit?.name ?? null,
        missingFields: matchedBit ? [] : ["انتخاب بیت اصلی (در فرم بعدی)"],
      },
    };
  }

  if (/داشبورد|گزارش|اعضا|تنظیمات|سطل|بیت|تگ/i.test(q) && q.length < 35) {
    const path = /داشبورد/.test(q)
      ? "/dashboard"
      : /گزارش/.test(q)
        ? "/reports"
        : /اعضا/.test(q)
          ? "/members"
          : /تنظیمات/.test(q)
            ? "/settings"
            : /سطل/.test(q)
              ? "/trash"
              : /تگ|رویداد/.test(q)
                ? "/tags"
                : "/bits";
    return {
      intent: "navigate",
      confidence: "heuristic",
      summary: `انتقال به بخش مرتبط`,
      data: { path, title: q },
    };
  }

  const priority: "low" | "normal" | "high" = /فوری|مهم|سریع|زیاد/.test(q)
    ? "high"
    : /کم/.test(q)
      ? "low"
      : "normal";

  return {
    intent: "create_task",
    confidence: "heuristic",
    summary: "تشخیص: ساخت تسک سریع",
    data: {
      title: q,
      bitId: matchedBit?.id ?? null,
      bitName: matchedBit?.name ?? null,
      assigneeId: matchedMember?.id ?? null,
      assigneeName: matchedMember?.fullName ?? null,
      priority,
      missingFields: matchedBit ? [] : ["انتخاب بیت"],
    },
  };
}

export async function POST(req: Request) {
  const ctx = await getAuthedContextWithPerms();
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);

  const body = await req.json();
  const parsed = CommandSchema.safeParse(body);
  if (!parsed.success) return jsonErr("دستور واردشده معتبر نیست.", 400);

  const [assocBits, assocMembers, savedAi] = await Promise.all([
    db
      .select({ id: bits.id, name: bits.name })
      .from(bits)
      .where(eq(bits.associationId, ctx.association.id)),
    db
      .select({ id: users.id, fullName: users.fullName })
      .from(associationMemberships)
      .innerJoin(users, eq(users.id, associationMemberships.userId))
      .where(eq(associationMemberships.associationId, ctx.association.id)),
    db
      .select()
      .from(aiSettings)
      .where(eq(aiSettings.associationId, ctx.association.id))
      .then((rows) => rows[0] ?? null)
      .catch(() => null),
  ]);

  const apiKey =
    savedAi?.apiKey?.trim() ||
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.AI_API_KEY?.trim() ||
    "";
  const provider =
    savedAi?.apiKey?.trim()
      ? savedAi.provider
      : process.env.AI_PROVIDER === "openai"
        ? "openai"
        : "gemini";

  if (!apiKey) {
    return jsonOk(heuristicParse(parsed.data.query, assocBits, assocMembers));
  }

  const systemPrompt = `You are the command router for a Persian student association task manager (Bitok).
Carefully distinguish between a SINGLE TASK vs a MULTI-STEP EVENT / PROJECT vs a MEETING:
1. "create_meeting": User wants to schedule a meeting/session ("جلسه", "میتینگ", "نشست"). Extract title, bitName (from: ${assocBits.map((b) => b.name).join(", ")}), location, startsAtHint, missingFields (in Persian).
2. "create_project": User describes an event, workshop, competition, campaign, hackathon, festival, or multi-step project requiring multiple tasks or cross-bit coordination (e.g. "می‌خوایم مسابقه برگزار کنیم", "رویداد معارفه پاییز", "کارگاه گیت با طراحی پوستر و ثبت‌نام"). Extract goal, bitName, missingFields (in Persian).
3. "create_task": User describes ONE single concrete action/deliverable (e.g. "طراحی پوستر کارگاه", "ارسال نامه رزرو سالن به آموزش", "تست فرم ثبت‌نام"). Extract title (concise actionable Persian title), bitName, assigneeName (from: ${assocMembers.map((m) => m.fullName).join(", ")}), priority ("low"|"normal"|"high"), missingFields (in Persian).
4. "navigate": User wants to go to a page (/dashboard, /tasks, /bits, /tags, /meetings, /members, /reports, /settings, /trash).

Return ONLY valid JSON:
{
  "intent": "create_meeting" | "create_project" | "create_task" | "navigate",
  "summary": "short Persian summary",
  "data": {
    "title": "...",
    "goal": "...",
    "bitName": "... or null",
    "assigneeName": "... or null",
    "priority": "normal",
    "location": "...",
    "startsAtHint": "...",
    "path": "/...",
    "missingFields": ["..."]
  }
}`;

  try {
    let rawJsonText = "";
    if (provider === "openai") {
      const baseUrl = (savedAi?.baseUrl?.trim() || "https://api.openai.com/v1").replace(/\/$/, "");
      const model = savedAi?.model?.trim() || "gpt-4o-mini";
      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.2,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: parsed.data.query },
          ],
        }),
      });
      if (res.ok) {
        const j = await res.json();
        rawJsonText = j?.choices?.[0]?.message?.content ?? "";
      }
    } else {
      const model = savedAi?.model?.trim() || "gemini-2.0-flash";
      const baseUrl = (
        savedAi?.baseUrl?.trim() ||
        "https://generativelanguage.googleapis.com/v1beta"
      ).replace(/\/$/, "");
      const res = await fetch(
        `${baseUrl}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [
              {
                role: "user",
                parts: [{ text: `${systemPrompt}\n\nUser input: ${parsed.data.query}` }],
              },
            ],
            generationConfig: {
              temperature: 0.2,
              responseMimeType: "application/json",
            },
          }),
        }
      );
      if (res.ok) {
        const j = await res.json();
        rawJsonText = j?.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
      }
    }

    if (rawJsonText) {
      const cleaned = rawJsonText.replace(/```json|```/g, "").trim();
      const llmParsed = JSON.parse(cleaned) as AiCommandResponse;
      const matchedBit = llmParsed.data?.bitName
        ? assocBits.find(
            (b) => b.name.toLowerCase() === llmParsed.data.bitName!.toLowerCase()
          )
        : undefined;
      const matchedMember = llmParsed.data?.assigneeName
        ? assocMembers.find((m) => m.fullName.includes(llmParsed.data.assigneeName!))
        : undefined;

      return jsonOk({
        intent: llmParsed.intent,
        confidence: "llm",
        summary: llmParsed.summary || "تحلیل هوشمند انجام شد",
        data: {
          ...llmParsed.data,
          bitId: matchedBit?.id ?? null,
          bitName: matchedBit?.name ?? llmParsed.data?.bitName ?? null,
          assigneeId: matchedMember?.id ?? null,
          assigneeName: matchedMember?.fullName ?? llmParsed.data?.assigneeName ?? null,
        },
      } satisfies AiCommandResponse);
    }
  } catch {
    // Fallback cleanly to heuristic
  }

  return jsonOk(heuristicParse(parsed.data.query, assocBits, assocMembers));
}
