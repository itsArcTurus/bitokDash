import type { LanguageModel } from "ai";
import { z } from "zod";
import {
  compactContextData,
  type ContextMemberInput,
  type ContextTaskInput,
} from "./context-builder";
import { buildDecomposePrompts, buildRepairPrompt } from "./prompts";
import { runStructuredObject } from "./provider";
import type {
  AiConfigOverride,
  AiUsage,
  DecomposeResult,
  GroundedBit,
  GroundedContext,
  ProposedTask,
} from "./types";
import { validateAndGroundTasks } from "./validator";

export type {
  AiConfigOverride,
  AiUsage,
  DecomposeResult,
  ProposedTask,
} from "./types";

export interface DecomposeGoalInput {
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
  groundedContext?: GroundedContext;
  isSecretary?: boolean;
  coordinatedBitIds?: string[];
  _modelOverride?: LanguageModel;
}

const ProposedTaskSchema = z.object({
  tempId: z.string().min(1),
  title: z.string().trim().min(2),
  description: z.string().nullable().optional(),
  suggestedBitName: z.string().nullable().optional(),
  suggestedAssigneeName: z.string().nullable().optional(),
  collaborationMode: z
    .enum(["internal", "outsourcing", "mentorship"])
    .nullable()
    .optional(),
  priority: z.enum(["low", "normal", "high"]).nullable().optional(),
  relativeDaysFromNow: z.number().nullable().optional(),
  dependsOnTempId: z.string().nullable().optional(),
  subtasks: z.array(z.string()).nullable().optional(),
});

const DecomposeAiResponseSchema = z.object({
  summary: z.string().trim().min(2),
  tasks: z.array(ProposedTaskSchema).min(1).max(12),
});

function normalizeSchemaTasks(
  tasks: z.infer<typeof ProposedTaskSchema>[]
): ProposedTask[] {
  return tasks.map((t, idx) => ({
    tempId: t.tempId?.trim() || `t${idx + 1}`,
    title: t.title.trim(),
    description: (t.description ?? "").trim(),
    suggestedBitName: t.suggestedBitName ?? null,
    suggestedAssigneeName: t.suggestedAssigneeName ?? null,
    collaborationMode: t.collaborationMode ?? "internal",
    priority: t.priority ?? "normal",
    relativeDaysFromNow:
      typeof t.relativeDaysFromNow === "number" &&
      Number.isFinite(t.relativeDaysFromNow)
        ? t.relativeDaysFromNow
        : 5,
    dependsOnTempId: t.dependsOnTempId ?? null,
    subtasks: (t.subtasks ?? [])
      .map((s) => s.trim())
      .filter((s) => s.length > 0)
      .slice(0, 8),
  }));
}

function mergeUsage(a?: AiUsage, b?: AiUsage): AiUsage | undefined {
  if (!a && !b) return undefined;
  const sumOpt = (x?: number, y?: number) =>
    x === undefined && y === undefined ? undefined : (x ?? 0) + (y ?? 0);
  const inputTokens = sumOpt(a?.inputTokens, b?.inputTokens);
  const outputTokens = sumOpt(a?.outputTokens, b?.outputTokens);
  const totalTokens = sumOpt(a?.totalTokens, b?.totalTokens);
  if (
    inputTokens === undefined &&
    outputTokens === undefined &&
    totalTokens === undefined
  ) {
    return undefined;
  }
  return { inputTokens, outputTokens, totalTokens };
}

function buildStandaloneContext(input: DecomposeGoalInput): GroundedContext {
  const allBitsInput = input.allBits ?? [];
  const matchedPrimary = allBitsInput.find(
    (b) => b.name.trim().toLowerCase() === input.bitName.trim().toLowerCase()
  );
  const primaryBit: GroundedBit = matchedPrimary
    ? {
        id: matchedPrimary.id,
        name: matchedPrimary.name,
        description: matchedPrimary.description || input.bitDescription || "",
      }
    : {
        id: input.bitName.trim() || "primary-bit",
        name: input.bitName,
        description: input.bitDescription || "",
      };

  const members: ContextMemberInput[] = (input.existingMembers ?? []).map(
    (name, idx) => ({
      id: `member-${idx + 1}`,
      fullName: name,
      bitRoles: [
        {
          bitId: primaryBit.id,
          bitName: primaryBit.name,
          role: "member",
        },
      ],
      loadLevel: "light",
    })
  );

  const tasks: ContextTaskInput[] = (input.existingTaskTitles ?? []).map(
    (title, idx) => ({
      id: `existing-${idx + 1}`,
      title,
      bitId: primaryBit.id,
      bitName: primaryBit.name,
      status: "todo",
      deletedAt: null,
    })
  );

  return compactContextData({
    associationName: input.associationName || "انجمن علمی دانشجویی",
    associationDescription: input.associationDescription || "",
    primaryBit,
    allBits: allBitsInput.length > 0 ? allBitsInput : [primaryBit],
    permissions: {
      isSecretary: input.isSecretary ?? false,
      coordinatedBitIds: input.coordinatedBitIds ?? [primaryBit.id],
    },
    members,
    tasks,
    eventTagName: input.eventTagName,
    targetDeadline: input.targetDeadline,
  });
}

function buildFallbackBreakdown(opts: {
  goal: string;
  ctx: GroundedContext;
}): DecomposeResult {
  const { goal, ctx } = opts;
  const goalText = goal.trim();
  const bitName = ctx.primaryBit.name;
  const tagNote = ctx.eventTagName ? ` (${ctx.eventTagName})` : "";
  const maxDays = Math.max(1, ctx.maxDeadlineDays || 60);

  const groundFallbackTasks = (
    rawTasks: Array<{
      tempId: string;
      title: string;
      description: string;
      priority: ProposedTask["priority"];
      relativeDaysFromNow: number;
      dependsOnTempId: string | null;
      subtasks: string[];
    }>
  ): ProposedTask[] =>
    rawTasks.map((t) => ({
      ...t,
      suggestedBitId: ctx.primaryBit.id,
      suggestedBitName: ctx.primaryBit.name,
      suggestedAssigneeId: null,
      suggestedAssigneeName: null,
      collaborationMode: "internal",
      relativeDaysFromNow: Math.max(1, Math.min(maxDays, t.relativeDaysFromNow)),
    }));

  const isEventOrContest =
    /مسابق|رویداد|همایش|کارگاه|بوت|سمینار|معارفه/i.test(goalText);
  const isMedia = /محتوا|پوستر|تیزر|رسانه|اینستا|کمپین/i.test(goalText);
  const isTech = /سایت|پورتال|سرور|سیستم|ربات|کد|داور/i.test(goalText);

  if (isTech && !isEventOrContest) {
    return {
      source: "fallback",
      model: "persian-planner-v1",
      repaired: false,
      summary: `تجزیه ساختارمند هدف فنی برای بیت ${bitName}${tagNote}`,
      tasks: groundFallbackTasks([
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
      ]),
    };
  }

  if (isMedia && !isEventOrContest) {
    return {
      source: "fallback",
      model: "persian-planner-v1",
      repaired: false,
      summary: `برنامه تولید و انتشار محتوا برای ${bitName}${tagNote}`,
      tasks: groundFallbackTasks([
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
      ]),
    };
  }

  return {
    source: "fallback",
    model: "persian-planner-v1",
    repaired: false,
    summary: `نقشه اجرایی ۵ مرحله‌ای پیشنهادی برای بیت ${bitName}${tagNote}`,
    tasks: groundFallbackTasks([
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
        description: ctx.hasBitMedia
          ? "هماهنگی با BitMedia برای پوستر و انتشار لینک ثبت‌نام"
          : "هماهنگی برای طراحی پوستر و انتشار لینک ثبت‌نام",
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
    ]),
  };
}

/**
 * Decomposes a high-level Persian goal into grounded, RBAC-scoped, DAG-valid tasks.
 * Runs a single primary `decomposer` structured call, deterministic validation/grounding,
 * at most one conditional `repair` call on critical violations, and graceful Persian fallback.
 */
export async function decomposeGoalToTasks(
  input: DecomposeGoalInput
): Promise<DecomposeResult> {
  const ctx = input.groundedContext ?? buildStandaloneContext(input);
  const { system, prompt } = buildDecomposePrompts(ctx, input.goal);

  const primaryRes = await runStructuredObject({
    tier: "decomposer",
    schema: DecomposeAiResponseSchema,
    system,
    prompt,
    temperature: 0.35,
    override: input.configOverride,
    _modelOverride: input._modelOverride,
  });

  if (!primaryRes.ok) {
    return {
      ...buildFallbackBreakdown({ goal: input.goal, ctx }),
      errorDetail: primaryRes.errorDetail,
    };
  }

  const primaryRawTasks = normalizeSchemaTasks(primaryRes.data.tasks);
  const rbacOpts = {
    isSecretary: input.isSecretary,
    coordinatedBitIds: input.coordinatedBitIds,
  };
  const primaryReport = validateAndGroundTasks(primaryRawTasks, ctx, rbacOpts);

  if (!primaryReport.needsRepair) {
    return {
      source: primaryRes.source,
      model: primaryRes.model,
      summary: primaryRes.data.summary,
      tasks: primaryReport.tasks,
      ...(primaryRes.usage ? { usage: primaryRes.usage } : {}),
      repaired: false,
      ...(primaryReport.warnings.length > 0
        ? { warnings: primaryReport.warnings }
        : {}),
    };
  }

  // Trigger at most 1 repair call when critical violations are detected
  const repairPrompts = buildRepairPrompt({
    ctx,
    originalJson: JSON.stringify({
      summary: primaryRes.data.summary,
      tasks: primaryRawTasks,
    }),
    violations: primaryReport.criticalViolations,
  });

  const repairRes = await runStructuredObject({
    tier: "repair",
    schema: DecomposeAiResponseSchema,
    system: repairPrompts.system,
    prompt: repairPrompts.prompt,
    temperature: 0.2,
    override: input.configOverride,
    _modelOverride: input._modelOverride,
  });

  if (!repairRes.ok) {
    if (primaryReport.tasks.length > 0) {
      return {
        source: primaryRes.source,
        model: primaryRes.model,
        summary: primaryRes.data.summary,
        tasks: primaryReport.tasks,
        ...(primaryRes.usage ? { usage: primaryRes.usage } : {}),
        repaired: false,
        ...(primaryReport.warnings.length > 0
          ? { warnings: primaryReport.warnings }
          : {}),
        errorDetail: repairRes.errorDetail,
      };
    }

    return {
      ...buildFallbackBreakdown({ goal: input.goal, ctx }),
      ...(primaryRes.usage ? { usage: primaryRes.usage } : {}),
      errorDetail: repairRes.errorDetail,
    };
  }

  const combinedUsage = mergeUsage(primaryRes.usage, repairRes.usage);
  const repairRawTasks = normalizeSchemaTasks(repairRes.data.tasks);
  const repairReport = validateAndGroundTasks(repairRawTasks, ctx, rbacOpts);

  if (!repairReport.needsRepair && repairReport.tasks.length > 0) {
    return {
      source: primaryRes.source,
      model: primaryRes.model,
      summary: repairRes.data.summary,
      tasks: repairReport.tasks,
      ...(combinedUsage ? { usage: combinedUsage } : {}),
      repaired: true,
      ...(repairReport.warnings.length > 0
        ? { warnings: repairReport.warnings }
        : {}),
    };
  }

  // Repair still produced violations or 0 tasks: degrade gracefully to surviving cleaned tasks or fallback
  if (repairReport.tasks.length > 0) {
    return {
      source: primaryRes.source,
      model: primaryRes.model,
      summary: repairRes.data.summary,
      tasks: repairReport.tasks,
      ...(combinedUsage ? { usage: combinedUsage } : {}),
      repaired: false,
      ...(repairReport.warnings.length > 0
        ? { warnings: repairReport.warnings }
        : {}),
      ...(repairReport.criticalViolations.length > 0
        ? { errorDetail: repairReport.criticalViolations.join(" | ") }
        : {}),
    };
  }

  if (primaryReport.tasks.length > 0) {
    return {
      source: primaryRes.source,
      model: primaryRes.model,
      summary: primaryRes.data.summary,
      tasks: primaryReport.tasks,
      ...(combinedUsage ? { usage: combinedUsage } : {}),
      repaired: false,
      ...(primaryReport.warnings.length > 0
        ? { warnings: primaryReport.warnings }
        : {}),
      errorDetail:
        repairReport.criticalViolations.join(" | ") ||
        "اصلاح خروجی مدل تسک معتبری تولید نکرد.",
    };
  }

  return {
    ...buildFallbackBreakdown({ goal: input.goal, ctx }),
    ...(combinedUsage ? { usage: combinedUsage } : {}),
    errorDetail:
      repairReport.criticalViolations.join(" | ") ||
      primaryReport.criticalViolations.join(" | "),
  };
}
