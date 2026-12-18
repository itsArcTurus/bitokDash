import type { LanguageModel } from "ai";
import { z } from "zod";
import { buildCommandPrompts } from "./prompts";
import { runStructuredObject } from "./provider";
import type {
  AiCommandResponse,
  AiConfigOverride,
  GroundedBit,
} from "./types";
import { normalizePersianText } from "./validator";

export type { AiCommandResponse } from "./types";

const CommandDataSchema = z.object({
  title: z.string().nullable().optional(),
  goal: z.string().nullable().optional(),
  question: z.string().nullable().optional(),
  bitName: z.string().nullable().optional(),
  assigneeName: z.string().nullable().optional(),
  tagName: z.string().nullable().optional(),
  priority: z.enum(["low", "normal", "high"]).nullable().optional(),
  location: z.string().nullable().optional(),
  startsAtHint: z.string().nullable().optional(),
  path: z.string().nullable().optional(),
  missingFields: z.array(z.string()).nullable().optional(),
});

/**
 * Zod schema validated by the AI SDK structured output layer for `/api/ai/command`.
 */
export const CommandSchema = z.object({
  intent: z.enum([
    "create_meeting",
    "create_project",
    "create_task",
    "decompose_task",
    "ask_ai",
    "navigate",
  ]),
  summary: z.string().trim().min(1),
  data: CommandDataSchema,
});

export interface RouteAiCommandInput {
  query: string;
  bits: GroundedBit[];
  members: Array<{ id: string; fullName: string }>;
  tags: Array<{ id: string; name: string }>;
  configOverride?: AiConfigOverride;
  _modelOverride?: LanguageModel;
}

function findGroundedItem<T>(
  rawName: string | null | undefined,
  items: T[],
  getLabel: (item: T) => string
): T | null {
  const trimmed = typeof rawName === "string" ? rawName.trim() : "";
  if (!trimmed) return null;

  const exact = items.find((item) => getLabel(item).trim() === trimmed);
  if (exact) return exact;

  const normalizedRaw = normalizePersianText(trimmed);
  if (!normalizedRaw) return null;

  return (
    items.find(
      (item) => normalizePersianText(getLabel(item)) === normalizedRaw
    ) ?? null
  );
}

function findMentionedItem<T>(
  normalizedQuery: string,
  items: T[],
  getLabel: (item: T) => string
): T | null {
  if (!normalizedQuery) return null;

  const candidates = items
    .map((item) => ({
      item,
      normLabel: normalizePersianText(getLabel(item)),
    }))
    .filter((entry) => entry.normLabel.length > 0)
    .sort((a, b) => b.normLabel.length - a.normLabel.length);

  return (
    candidates.find((entry) => normalizedQuery.includes(entry.normLabel))
      ?.item ?? null
  );
}

function toAsciiDigits(input: string): string {
  return input
    .replace(/[\u06F0-\u06F9]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (ch) => String(ch.charCodeAt(0) - 0x0660));
}

function normalizeCommandChars(input: string): string {
  return toAsciiDigits(input)
    .replace(/[\u064A\u0649]/g, "ی")
    .replace(/\u0643/g, "ک");
}

function trimOptional(value: string | null | undefined): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed || undefined;
}

function sanitizeInternalPath(
  value: string | null | undefined
): string | undefined {
  const trimmed = trimOptional(value);
  if (!trimmed) return undefined;
  return trimmed.startsWith("/") && !trimmed.startsWith("//")
    ? trimmed
    : undefined;
}

/**
 * Deterministic offline fallback parser for command-palette queries using
 * normalized Persian text matching for bits, members, and tags.
 */
export function heuristicCommandParse(
  query: string,
  bits: GroundedBit[],
  members: Array<{ id: string; fullName: string }>,
  tags: Array<{ id: string; name: string }> = []
): AiCommandResponse {
  const q = query.trim();
  const normQuery = normalizePersianText(q);
  const asciiQuery = normalizeCommandChars(q);

  const matchedBit = findMentionedItem(normQuery, bits, (b) => b.name);
  const matchedMember = findMentionedItem(
    normQuery,
    members,
    (m) => m.fullName
  );
  const matchedTag = findMentionedItem(normQuery, tags, (t) => t.name);

  if (/تسک.*بشکن|بشکن.*زیرتسک|ساده‌تر بشکن|تقسیم این تسک/i.test(normQuery)) {
    return {
      intent: "decompose_task",
      confidence: "heuristic",
      summary: "تشخیص: شکستن تسک به زیرتسک‌های ساده‌تر",
      data: {
        question: q,
        bitId: matchedBit?.id ?? null,
        bitName: matchedBit?.name ?? null,
        tagId: matchedTag?.id ?? null,
        tagName: matchedTag?.name ?? null,
      },
    };
  }

  if (/[؟?]$/.test(q) || /^(چیه|چطور|کدوم|وضعیت|چه تسک|کی|چند تا)\b/i.test(normQuery)) {
    return {
      intent: "ask_ai",
      confidence: "heuristic",
      summary: "تشخیص: پرسش از دستیار هوشمند",
      data: {
        question: q,
        bitId: matchedBit?.id ?? null,
        bitName: matchedBit?.name ?? null,
        tagId: matchedTag?.id ?? null,
        tagName: matchedTag?.name ?? null,
      },
    };
  }

  if (/جلسه|میتینگ|meeting|نشست/i.test(normQuery)) {
    const missing: string[] = [];
    if (!/ساعت|\d{1,2}[:.]\d{2}/.test(asciiQuery)) {
      missing.push("ساعت دقیق جلسه");
    }
    if (
      !/امروز|فردا|شنبه|یکشنبه|دوشنبه|سه‌شنبه|سه شنبه|چهارشنبه|پنج‌شنبه|پنج شنبه|جمعه|\d+\/\d+/.test(
        asciiQuery
      )
    ) {
      missing.push("تاریخ برگزاری");
    }

    return {
      intent: "create_meeting",
      confidence: "heuristic",
      summary: "تشخیص: ثبت جلسه جدید",
      data: {
        title:
          q.replace(/^(جلسه|ست کردن جلسه|ساخت جلسه)\s*/i, "").trim() ||
          "جلسه هماهنگی",
        bitId: matchedBit?.id ?? null,
        bitName: matchedBit?.name ?? null,
        tagId: matchedTag?.id ?? null,
        tagName: matchedTag?.name ?? null,
        startsAtHint: q,
        missingFields: missing,
      },
    };
  }

  if (
    /رویداد|پروژه|مسابقه|برگزار|کمپین|ایونت|کارگاه|سمینار|بوت‌کمپ|بوت کمپ|جشنواره|نمایشگاه|هکاتون|کارهای اصلی|زیرتسک|چند مرحله/i.test(
      normQuery
    ) ||
    q.split(/[،,\n]/).length >= 3
  ) {
    return {
      intent: "create_project",
      confidence: "heuristic",
      summary: "تشخیص: ساخت رویداد / پروژه چندمرحله‌ای با هوش مصنوعی",
      data: {
        goal: q,
        bitId: matchedBit?.id ?? null,
        bitName: matchedBit?.name ?? null,
        tagId: matchedTag?.id ?? null,
        tagName: matchedTag?.name ?? null,
        missingFields: matchedBit ? [] : ["انتخاب بیت اصلی (در فرم بعدی)"],
      },
    };
  }

  if (/خانه|داشبورد|دایره|بیت|رویداد|ایونت|تسک|درخواست|همکاری|تقویم|چت|پیام|جلسه|میتینگ|اعلان|تنظیمات/i.test(normQuery) && q.length < 35) {
    const path = /تقویم/.test(normQuery)
      ? "/calendar"
      : /چت|پیام/.test(normQuery)
        ? "/messages"
        : /جلسه|میتینگ/.test(normQuery)
          ? "/meetings"
          : /درخواست|وقفه|انصراف/.test(normQuery)
            ? "/requests"
            : /همکاری/.test(normQuery)
              ? "/collaborations"
              : /اعلان/.test(normQuery)
                ? "/notifications"
                : /تنظیمات/.test(normQuery)
                  ? "/settings"
                  : /تسک/.test(normQuery)
                    ? "/tasks"
                    : /خانه|داشبورد/.test(normQuery)
                      ? "/"
                      : "/circles";
    return {
      intent: "navigate",
      confidence: "heuristic",
      summary: "انتقال به بخش مرتبط",
      data: { path, title: q },
    };
  }

  const priority: "low" | "normal" | "high" = /فوری|مهم|سریع|زیاد/.test(normQuery)
    ? "high"
    : /کم/.test(normQuery)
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
      tagId: matchedTag?.id ?? null,
      tagName: matchedTag?.name ?? null,
      priority,
      missingFields: matchedBit ? [] : ["انتخاب بیت"],
    },
  };
}

/**
 * Routes a Persian command-palette query using the `router` AI tier with Zod schema
 * validation and grounded bit/member/tag matching, falling back cleanly to
 * `heuristicCommandParse` when credentials are missing or upstream calls fail.
 */
export async function routeAiCommand(
  input: RouteAiCommandInput
): Promise<AiCommandResponse> {
  const { system, prompt } = buildCommandPrompts({
    bits: input.bits,
    members: input.members,
    tags: input.tags,
    query: input.query,
  });

  const aiResult = await runStructuredObject({
    tier: "router",
    schema: CommandSchema,
    system,
    prompt,
    temperature: 0.15,
    override: input.configOverride,
    _modelOverride: input._modelOverride,
  });

  if (!aiResult.ok) {
    return heuristicCommandParse(
      input.query,
      input.bits,
      input.members,
      input.tags
    );
  }

  const raw = aiResult.data;
  const matchedBit = findGroundedItem(
    raw.data.bitName,
    input.bits,
    (b) => b.name
  );
  const matchedMember = findGroundedItem(
    raw.data.assigneeName,
    input.members,
    (m) => m.fullName
  );
  const matchedTag = findGroundedItem(
    raw.data.tagName,
    input.tags,
    (t) => t.name
  );

  const title = trimOptional(raw.data.title);
  const goal = trimOptional(raw.data.goal);
  const question = trimOptional(raw.data.question);
  const location = trimOptional(raw.data.location);
  const startsAtHint = trimOptional(raw.data.startsAtHint);
  const path = sanitizeInternalPath(raw.data.path);
  const priority = raw.data.priority ?? undefined;
  const missingFields = (raw.data.missingFields ?? [])
    .map((item) => item.trim())
    .filter(Boolean);

  return {
    intent: raw.intent,
    confidence: "llm",
    summary: raw.summary.trim() || "تحلیل هوشمند انجام شد",
    ...(aiResult.usage ? { usage: aiResult.usage } : {}),
    data: {
      ...(title ? { title } : {}),
      ...(goal ? { goal } : {}),
      ...(question ? { question } : {}),
      bitId: matchedBit?.id ?? null,
      bitName: matchedBit?.name ?? null,
      assigneeId: matchedMember?.id ?? null,
      assigneeName: matchedMember?.fullName ?? null,
      tagId: matchedTag?.id ?? null,
      tagName: matchedTag?.name ?? null,
      ...(priority ? { priority } : {}),
      ...(location ? { location } : {}),
      ...(startsAtHint ? { startsAtHint } : {}),
      ...(path ? { path } : {}),
      missingFields,
    },
  };
}
