import { z } from "zod";
import type { TaskPriority } from "./constants";

export interface ProposedTask {
  tempId: string;
  title: string;
  description: string;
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
}

const ProposedTaskSchema = z.object({
  tempId: z.string().min(1),
  title: z.string().min(2),
  description: z.string().default(""),
  priority: z.enum(["low", "normal", "high"]).default("normal"),
  relativeDaysFromNow: z.number().int().min(0).max(180).default(5),
  dependsOnTempId: z.string().nullable().optional().default(null),
  subtasks: z.array(z.string().min(1)).max(8).default([]),
});

const AiResponseSchema = z.object({
  summary: z.string().min(2),
  tasks: z.array(ProposedTaskSchema).min(2).max(12),
});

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
  eventTagName?: string;
  targetDeadline?: string;
  existingMembers?: string[];
  configOverride?: AiConfigOverride;
}): Promise<DecomposeResult> {
  const systemPrompt = `تو یک مدیر فنی و برنامه‌ریز اجرایی حرفه‌ای برای انجمن‌های علمی دانشجویی (سامانه بیتوک) هستی.
کاربر یک هدف کلی یا مسئله به تو می‌دهد و تو باید آن را به ۴ تا ۷ تسک عملیاتی، شفاف، بدون بوروکراسی و کاملاً به زبان فارسی تبدیل کنی.
قوانین خروجی JSON:
- فقط JSON خالص برگردان با ساختار دقیق:
{
  "summary": "یک جمله کوتاه فارسی درباره منطق این برنامه‌ریزی",
  "tasks": [
    {
      "tempId": "t1",
      "title": "عنوان کوتاه و واضح تسک",
      "description": "توضیح کاربردی ۱ تا ۲ خطی",
      "priority": "high" | "normal" | "low",
      "relativeDaysFromNow": عدد صحیح بین 1 تا 45,
      "dependsOnTempId": null یا tempId یکی از تسک‌های قبلی اگر پیش‌نیاز مستقیم است,
      "subtasks": ["زیرتسک ۱", "زیرتسک ۲"]
    }
  ]
}`;

  const userPrompt = `بیت مسئول: ${input.bitName}${input.bitDescription ? ` (${input.bitDescription})` : ""}
${input.eventTagName ? `تگ رویداد: ${input.eventTagName}` : ""}
${input.targetDeadline ? `ددلاین هدف نهایی: ${input.targetDeadline}` : ""}
هدف یا مسئله:
${input.goal}`;

  const override = input.configOverride;
  const provider = (
    override?.provider ||
    process.env.AI_PROVIDER ||
    "gemini"
  ).toLowerCase();
  const overrideKey = override?.apiKey?.trim();
  const geminiKey =
    overrideKey && provider === "gemini"
      ? overrideKey
      : process.env.GEMINI_API_KEY?.trim();
  const openAiBase =
    override?.baseUrl?.trim() ||
    process.env.AI_BASE_URL?.trim() ||
    (provider === "openai" && overrideKey
      ? "https://api.groq.com/openai/v1"
      : undefined);
  const openAiKey =
    overrideKey && provider === "openai"
      ? overrideKey
      : process.env.AI_API_KEY?.trim();

  try {
    if (provider === "gemini" && geminiKey) {
      const model =
        override?.model?.trim() ||
        process.env.AI_MODEL?.trim() ||
        "gemini-2.5-flash";
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [
              {
                role: "user",
                parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }],
              },
            ],
            generationConfig: {
              temperature: 0.35,
              responseMimeType: "application/json",
            },
          }),
        }
      );
      clearTimeout(timeout);

      if (res.ok) {
        const data = await res.json();
        const text =
          data?.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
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
      }
    } else if (openAiBase && openAiKey) {
      const model =
        override?.model?.trim() ||
        process.env.AI_MODEL?.trim() ||
        "llama-3.3-70b-versatile";
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);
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
      clearTimeout(timeout);

      if (res.ok) {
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
      }
    }
  } catch {
    // Fall back deterministically so UI never fails with 500
  }

  return buildFallbackBreakdown(input);
}
