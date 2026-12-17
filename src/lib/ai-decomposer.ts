import { z } from "zod";
import type { TaskPriority } from "./constants";

export interface ProposedTask {
  tempId: string;
  title: string;
  description: string;
  suggestedBitName?: string | null;
  priority: TaskPriority;
  relativeDaysFromNow: number;
  dependsOnTempId: string | null;
  subtasks: string[];
}

export interface DecomposeResult {
  source: "gemini" | "openai_compatible" | "fallback";
  model?: string;
  summary: string;
  tasks: ProposedTask[];
  errorDetail?: string;
}

const ProposedTaskSchema = z.object({
  tempId: z.coerce.string().min(1),
  title: z.string().trim().min(2),
  description: z.string().optional().default(""),
  suggestedBitName: z.string().nullable().optional().default(null),
  priority: z.enum(["low", "normal", "high"]).catch("normal"),
  relativeDaysFromNow: z.coerce
    .number()
    .catch(5)
    .transform((n) => Math.max(0, Math.min(180, Math.round(n)))),
  dependsOnTempId: z.string().nullable().optional().default(null),
  subtasks: z
    .array(z.string().trim())
    .transform((arr) => arr.filter((s) => s.length > 0).slice(0, 8))
    .default([]),
});

const AiResponseSchema = z.object({
  summary: z.string().trim().min(2),
  tasks: z.array(ProposedTaskSchema).min(1).max(12),
});

function normalizeApiKey(raw?: string): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw.trim().replace(/^["']+|["']+$/g, "").trim();
  return cleaned || undefined;
}

function normalizeGeminiModel(raw?: string): string {
  const cleaned = (raw || "").trim().replace(/^models\//i, "");
  return cleaned || "gemini-2.5-flash";
}

function extractGeminiResponseText(data: unknown): string {
  const candidates = (
    data as {
      candidates?: Array<{
        content?: {
          parts?: Array<{ text?: unknown; thought?: unknown }>;
        };
      }>;
    }
  )?.candidates;
  const parts = candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts) || parts.length === 0) return "";

  // Gemini 2.5 / 3.x thinking models may put `{ thought: true, text: "..." }` before the answer part.
  const nonThoughtText = parts
    .filter((p) => !p?.thought && typeof p?.text === "string")
    .map((p) => p.text as string)
    .join("\n")
    .trim();

  if (nonThoughtText) return nonThoughtText;

  return parts
    .filter((p) => typeof p?.text === "string")
    .map((p) => p.text as string)
    .join("\n")
    .trim();
}

async function readApiErrorDetail(res: Response): Promise<string> {
  try {
    const raw = await res.text();
    try {
      const parsed = JSON.parse(raw) as {
        error?: { message?: string; status?: string };
        message?: string;
      };
      const msg = parsed?.error?.message || parsed?.message;
      const status = parsed?.error?.status;
      if (msg) {
        return `HTTP ${res.status}${status ? ` (${status})` : ""}: ${msg}`;
      }
    } catch {
      // non-JSON error body
    }
    return `HTTP ${res.status}${raw ? `: ${raw.slice(0, 200)}` : ""}`;
  } catch {
    return `HTTP ${res.status}`;
  }
}

function extractJsonText(raw: string): string {
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    return fenceMatch[1].trim();
  }
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

function sanitizeDependencies(tasks: ProposedTask[]): ProposedTask[] {
  const indexMap = new Map(tasks.map((t, i) => [t.tempId, i]));
  return tasks.map((task, idx) => {
    if (!task.dependsOnTempId) return { ...task, dependsOnTempId: null };
    const depIdx = indexMap.get(task.dependsOnTempId);
    // Only allow dependencies referencing an earlier task in the list to guarantee DAG
    if (depIdx === undefined || depIdx >= idx) {
      return { ...task, dependsOnTempId: null };
    }
    return task;
  });
}

function buildFallbackBreakdown(input: {
  goal: string;
  bitName: string;
  eventTagName?: string;
}): DecomposeResult {
  const goalText = input.goal.trim();
  const tagNote = input.eventTagName ? ` (${input.eventTagName})` : "";

  const isEventOrContest =
    /مسابق|رویداد|همایش|کارگاه|بوت|سمینار|معارفه/i.test(goalText);
  const isMedia = /محتوا|پوستر|تیزر|رسانه|اینستا|کمپین/i.test(goalText);
  const isTech = /سایت|پورتال|سرور|سیستم|ربات|کد|داور/i.test(goalText);

  if (isTech && !isEventOrContest) {
    return {
      source: "fallback",
      model: "persian-planner-v1",
      summary: `تجزیه ساختارمند هدف فنی برای بیت ${input.bitName}${tagNote}`,
      tasks: [
        {
          tempId: "t1",
          title: `مشخص‌سازی نیازمندی‌ها و معماری اولیه: ${goalText.slice(0, 48)}`,
          description: "تعیین محدوده فنی، مدل داده و دسترسی‌های مورد نیاز",
          priority: "high",
          relativeDaysFromNow: 2,
          dependsOnTempId: null,
          subtasks: ["فهرست نیازمندی‌های اصلی", "تایید ساختار با کوردینیتور"],
        },
        {
          tempId: "t2",
          title: "پیاده‌سازی هسته اصلی و APIهای مورد نیاز",
          description: "توسعه بخش‌های کلیدی و ذخیره امن داده‌ها",
          priority: "high",
          relativeDaysFromNow: 6,
          dependsOnTempId: "t1",
          subtasks: ["توسعه ماژول مرکزی", "تست واحد مسیرهای حساس"],
        },
        {
          tempId: "t3",
          title: "طراحی رابط کاربری و اتصال به سرویس",
          description: "ساخت صفحات تعاملی و بررسی تجربه کاربری موبایل و دسکتاپ",
          priority: "normal",
          relativeDaysFromNow: 9,
          dependsOnTempId: "t2",
          subtasks: ["چیدمان راست‌به‌چپ", "بررسی حالت‌های خطا و لودینگ"],
        },
        {
          tempId: "t4",
          title: "تست نهایی، استقرار و مستندسازی تحویل",
          description: "بررسی امنیت، دیپلوی و آموزش استفاده به اعضای انجمن",
          priority: "normal",
          relativeDaysFromNow: 12,
          dependsOnTempId: "t3",
          subtasks: ["تست پایانه‌به‌پایانه", "استقرار نهایی"],
        },
      ],
    };
  }

  if (isMedia && !isEventOrContest) {
    return {
      source: "fallback",
      model: "persian-planner-v1",
      summary: `برنامه تولید و انتشار محتوا برای ${input.bitName}${tagNote}`,
      tasks: [
        {
          tempId: "t1",
          title: `تدوین سناریو و پیام کلیدی: ${goalText.slice(0, 48)}`,
          description: "مشخص کردن لحن، مخاطب هدف و اطلاعات ضروری اطلاع‌رسانی",
          priority: "high",
          relativeDaysFromNow: 2,
          dependsOnTempId: null,
          subtasks: ["جمع‌آوری اطلاعات دقیق از بیت مربوطه", "نگارش متن پیش‌نویس"],
        },
        {
          tempId: "t2",
          title: "طراحی اقلام گرافیکی (پوستر، کاور و استوری)",
          description: "طراحی مطابق هویت بصری انجمن در ابعاد استاندارد شبکه‌ها",
          priority: "high",
          relativeDaysFromNow: 5,
          dependsOnTempId: "t1",
          subtasks: ["طراحی نسخه اصلی پوستر", "تهیه خروجی استوری و بنر"],
        },
        {
          tempId: "t3",
          title: "بازبینی نهایی متن و طرح با دبیر و کوردینیتور",
          description: "اطمینان از صحت تاریخ‌ها، لینک ثبت‌نام و لوگوها",
          priority: "normal",
          relativeDaysFromNow: 6,
          dependsOnTempId: "t2",
          subtasks: ["چک املایی و لینک‌ها", "تایید نهایی انتشار"],
        },
        {
          tempId: "t4",
          title: "انتشار زمان‌بندی‌شده و پاسخ به پرسش‌های مخاطبان",
          description: "پست‌گذاری در کانال تلگرام، اینستاگرام و گروه‌های دانشکده",
          priority: "normal",
          relativeDaysFromNow: 8,
          dependsOnTempId: "t3",
          subtasks: ["انتشار در کانال‌ها", "پین کردن پیام اطلاع‌رسانی"],
        },
      ],
    };
  }

  return {
    source: "fallback",
    model: "persian-planner-v1",
    summary: `نقشه اجرایی ۵ مرحله‌ای پیشنهادی برای بیت ${input.bitName}${tagNote}`,
    tasks: [
      {
        tempId: "t1",
        title: `تعریف دقیق برنامه، بودجه و زمان‌بندی: ${goalText.slice(0, 45)}`,
        description: "مشخص کردن اهداف جزئی، ظرفیت، تاریخ شمسی اجرا و نیازمندی‌ها",
        priority: "high",
        relativeDaysFromNow: 2,
        dependsOnTempId: null,
        subtasks: ["تعیین تاریخ و مکان پیشنهادی", "برآورد منابع و اعضای درگیر"],
      },
      {
        tempId: "t2",
        title: "اخذ مجوزهای دانشگاهی و هماهنگی زیرساخت/سالن",
        description: "ثبت نامه رسمی در معاونت فرهنگی و رزرو امکانات مورد نیاز",
        priority: "high",
        relativeDaysFromNow: 5,
        dependsOnTempId: "t1",
        subtasks: ["تنظیم متن نامه مجوز", "پیگیری تایید نهایی"],
      },
      {
        tempId: "t3",
        title: "آماده‌سازی محتوای علمی، سوالات یا سرفصل‌های اجرایی",
        description: "تولید و بازبینی محتوای تخصصی توسط اعضای بیت و منتورها",
        priority: "high",
        relativeDaysFromNow: 7,
        dependsOnTempId: "t1",
        subtasks: ["نگارش بسته محتوایی", "بازبینی تخصصی با منتور"],
      },
      {
        tempId: "t4",
        title: "طراحی اقلام رسانه‌ای، فرم ثبت‌نام و اطلاع‌رسانی عمومی",
        description: "هماهنگی با BitMedia برای پوستر و انتشار لینک ثبت‌نام",
        priority: "normal",
        relativeDaysFromNow: 8,
        dependsOnTempId: "t2",
        subtasks: ["ساخت فرم ثبت‌نام", "انتشار فراخوان در کانال‌های دانشکده"],
      },
      {
        tempId: "t5",
        title: "اجرای آزمون خشک (Dry Run)، برگزاری و جمع‌بندی بازخوردها",
        description: "تست کامل روند اجرا یک روز قبل از رویداد و ثبت گزارش پایانی",
        priority: "normal",
        relativeDaysFromNow: 12,
        dependsOnTempId: "t3",
        subtasks: ["چک‌لیست روز اجرا", "ارسال فرم نظرسنجی و ثبت گزارش شورا"],
      },
    ],
  };
}

export interface AiConfigOverride {
  provider?: "gemini" | "openai";
  apiKey?: string;
  baseUrl?: string;
  model?: string;
}

export async function decomposeGoalToTasks(input: {
  goal: string;
  bitName: string;
  bitDescription?: string;
  associationName?: string;
  associationDescription?: string;
  allBits?: Array<{ id: string; name: string; description: string }>;
  existingTaskTitles?: string[];
  eventTagName?: string;
  targetDeadline?: string;
  existingMembers?: string[];
  configOverride?: AiConfigOverride;
}): Promise<DecomposeResult> {
  const bitsContext =
    input.allBits && input.allBits.length > 0
      ? input.allBits
          .map(
            (b) =>
              `- ${b.name}${b.description ? `: ${b.description}` : ""}`
          )
          .join("\n")
      : `- ${input.bitName}${input.bitDescription ? `: ${input.bitDescription}` : ""}`;

  const existingContext =
    input.existingTaskTitles && input.existingTaskTitles.length > 0
      ? `\nتسک‌های از قبل موجود (به هیچ وجه تسک تکراری یا هم‌معنی این‌ها نساز):\n${input.existingTaskTitles
          .slice(0, 25)
          .map((t) => `- ${t}`)
          .join("\n")}`
      : "";

  const systemPrompt = `تو یک دستیار هوشمند و برنامه‌ریز اجرایی دقیق برای «${input.associationName || "انجمن علمی دانشجویی"}» در سامانه مدیریت کار «بیتوک» هستی.
${input.associationDescription ? `درباره انجمن: ${input.associationDescription}\n` : ""}
ساختار سازمانی و سلسله‌مراتب مسئولیت‌ها در این سامانه:
- دبیر انجمن و حلقه اصلی: نظارت کلان، اخذ مجوزها و هماهنگی بین بیت‌ها.
- کوردینیتور بیت: مدیر اجرایی یک بیت تخصصی که تسک‌های همان بیت را تعریف و به اعضا واگذار می‌کند.
- منتور زیربخش: راهنما و ناظر تخصصی روی یک رویداد/تگ که کیفیت خروجی را بررسی می‌کند.
- عضو بیت و عضو عادی: اجرای دقیق تسک‌های مشخص و قابل تحویل.

بیت‌ها (تیم‌های تخصصی) فعال در این انجمن و شرح وظایف آن‌ها:
${bitsContext}

قوانین بسیار مهم برای خروجی:
1. هدف کاربر را دقیق به ۴ تا ۷ تسک کاملاً عملیاتی، متمایز، غیرتکراری و مرتبط با ساختار واقعی این انجمن بشکن.
2. برای هر تسک، بر اساس نوع کار (مثلاً طراحی پوستر/رسانه یا توسعه فنی یا هماهنگی اجرایی)، مناسب‌ترین بیت را از فهرست بیت‌های بالا در فیلد "suggestedBitName" قرار بده (اگر مربوط به همین بیت اصلی است نام همین بیت را بگذار).
3. از ساختن تسک‌های مبهم یا تکراری یا غیرمرتبط با فعالیت دانشجویی خودداری کن.
4. اگر ددلاین هدف نهایی مشخص شده، "relativeDaysFromNow" را طوری تنظیم کن که تسک‌های پیش‌نیاز زودتر و همه کارها قبل از تاریخ هدف تمام شوند.
5. فقط JSON خالص برگردان با ساختار دقیق:
{
  "summary": "یک جمله کوتاه فارسی درباره منطق این برنامه‌ریزی و همکاری بیت‌ها",
  "tasks": [
    {
      "tempId": "t1",
      "title": "عنوان کوتاه، دقیق و عملیاتی تسک",
      "description": "توضیح کاربردی ۱ تا ۲ خطی درباره خروجی مورد انتظار",
      "suggestedBitName": "نام دقیق یکی از بیت‌های انجمن",
      "priority": "high" | "normal" | "low",
      "relativeDaysFromNow": عدد صحیح بین 1 تا 60,
      "dependsOnTempId": null یا tempId یکی از تسک‌های قبلی اگر پیش‌نیاز مستقیم است,
      "subtasks": ["زیرتسک ۱", "زیرتسک ۲"]
    }
  ]
}`;

  const userPrompt = `بیت شروع‌کننده / اصلی: ${input.bitName}${input.bitDescription ? ` (${input.bitDescription})` : ""}
${input.eventTagName ? `عنوان رویداد / پروژه: ${input.eventTagName}` : ""}
${input.targetDeadline ? `تاریخ هدف نهایی (ددلاین رویداد): ${input.targetDeadline}` : ""}${existingContext}

توضیح و هدف کاربر:
${input.goal}`;

  const override = input.configOverride;
  const provider = (
    override?.provider ||
    process.env.AI_PROVIDER ||
    "gemini"
  ).toLowerCase();
  const overrideKey = normalizeApiKey(override?.apiKey);
  const geminiKey =
    overrideKey && provider === "gemini"
      ? overrideKey
      : normalizeApiKey(process.env.GEMINI_API_KEY);
  const openAiBase =
    override?.baseUrl?.trim() ||
    process.env.AI_BASE_URL?.trim() ||
    (provider === "openai" && overrideKey
      ? "https://api.groq.com/openai/v1"
      : undefined);
  const openAiKey =
    overrideKey && provider === "openai"
      ? overrideKey
      : normalizeApiKey(process.env.AI_API_KEY);

  let errorDetail: string | undefined;

  try {
    if (provider === "gemini" && geminiKey) {
      const explicitModel = override?.model?.trim() || process.env.AI_MODEL?.trim();
      const candidateModels = explicitModel
        ? [normalizeGeminiModel(explicitModel)]
        : [
            "gemini-2.5-flash",
            "gemini-2.5-flash-lite",
            "gemini-3.5-flash-lite",
            "gemini-2.0-flash",
          ];

      for (const model of candidateModels) {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 30000);
        try {
          const res = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "x-goog-api-key": geminiKey,
              },
              signal: controller.signal,
              body: JSON.stringify({
                systemInstruction: {
                  parts: [{ text: systemPrompt }],
                },
                contents: [
                  {
                    role: "user",
                    parts: [{ text: userPrompt }],
                  },
                ],
                generationConfig: {
                  temperature: 0.35,
                  responseMimeType: "application/json",
                },
              }),
            }
          );

          if (!res.ok) {
            errorDetail = await readApiErrorDetail(res);
            // Only try alternate default models when the model itself is not found/retired
            if (res.status === 404 && !explicitModel) {
              continue;
            }
            break;
          }

          const data = await res.json();
          const text = extractGeminiResponseText(data);
          if (!text) {
            errorDetail = "پاسخ خالی از Gemini دریافت شد.";
            break;
          }

          const parsed = AiResponseSchema.safeParse(
            JSON.parse(extractJsonText(text))
          );
          if (parsed.success) {
            return {
              source: "gemini",
              model,
              summary: parsed.data.summary,
              tasks: sanitizeDependencies(parsed.data.tasks),
            };
          }
          errorDetail = "ساختار JSON خروجی مدل با قالب مورد انتظار همخوانی نداشت.";
          break;
        } finally {
          clearTimeout(timeout);
        }
      }
    } else if (openAiBase && openAiKey) {
      const model =
        override?.model?.trim() ||
        process.env.AI_MODEL?.trim() ||
        "llama-3.3-70b-versatile";
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 30000);
      try {
        const endpoint = `${openAiBase.replace(/\/$/, "")}/chat/completions`;
        const res = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${openAiKey}`,
          },
          signal: controller.signal,
          body: JSON.stringify({
            model,
            temperature: 0.35,
            response_format: { type: "json_object" },
            messages: [
              { role: "system", content: systemPrompt },
              { role: "user", content: userPrompt },
            ],
          }),
        });

        if (!res.ok) {
          errorDetail = await readApiErrorDetail(res);
        } else {
          const data = await res.json();
          const text = data?.choices?.[0]?.message?.content ?? "";
          const parsed = AiResponseSchema.safeParse(
            JSON.parse(extractJsonText(text))
          );
          if (parsed.success) {
            return {
              source: "openai_compatible",
              model,
              summary: parsed.data.summary,
              tasks: sanitizeDependencies(parsed.data.tasks),
            };
          }
          errorDetail = "ساختار JSON خروجی مدل با قالب مورد انتظار همخوانی نداشت.";
        }
      } finally {
        clearTimeout(timeout);
      }
    } else if (provider === "gemini") {
      errorDetail = "کلید GEMINI_API_KEY ثبت نشده است.";
    } else {
      errorDetail = "کلید API یا Base URL سرویس سازگار با OpenAI ثبت نشده است.";
    }
  } catch (err) {
    if (err instanceof Error) {
      errorDetail =
        err.name === "AbortError"
          ? "زمان پاسخ‌گویی API تمام شد (Timeout 30s)."
          : err.message;
    } else {
      errorDetail = "خطای ناشناخته در ارتباط با API.";
    }
  }

  return {
    ...buildFallbackBreakdown(input),
    errorDetail,
  };
}
