import type { TaskPriority } from "../constants";
import type {
  GroundedBit,
  GroundedContext,
  GroundedMember,
  ProposedTask,
  ValidationReport,
} from "./types";

export type { ValidationReport } from "./types";

const DUPLICATE_SIMILARITY_THRESHOLD = 0.75;

const PERSIAN_STOPWORDS = new Set([
  "و",
  "در",
  "به",
  "از",
  "با",
  "برای",
  "تا",
  "بر",
  "یا",
  "که",
  "این",
  "آن",
  "یک",
  "را",
  "هم",
  "است",
  "بود",
  "شد",
  "شود",
  "های",
  "ها",
  "می",
]);

const VALID_PRIORITIES = new Set<TaskPriority>(["low", "normal", "high"]);
const VALID_COLLAB_MODES = new Set<NonNullable<ProposedTask["collaborationMode"]>>([
  "internal",
  "outsourcing",
  "mentorship",
]);

function isBitMediaName(name: string): boolean {
  return name.trim().toLowerCase().replace(/[\s_-]+/g, "") === "bitmedia";
}

/**
 * Normalizes Persian/Arabic text for deterministic matching and similarity scoring:
 * maps Arabic kaf/yeh/teh-marbuta/alef variants, strips diacritics, replaces ZWNJ
 * with spaces, converts Persian/Arabic-Indic digits to ASCII, removes punctuation,
 * lowercases Latin characters, and collapses whitespace.
 */
export function normalizePersianText(input: string): string {
  if (!input) return "";

  const mapped = input
    .replace(/[\u0640\u064B-\u065F\u0670]/g, "")
    .replace(/[\u064A\u0649]/g, "ی")
    .replace(/\u0643/g, "ک")
    .replace(/\u0629/g, "ه")
    .replace(/[\u0623\u0625]/g, "ا")
    .replace(/[\u200C\u200D\u200E\u200F\uFEFF]/g, " ")
    .replace(/[\u06F0-\u06F9]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (ch) => String(ch.charCodeAt(0) - 0x0660))
    .replace(/[^\p{L}\p{N}\s]/gu, " ");

  return mapped.toLowerCase().replace(/\s+/g, " ").trim();
}

function getContentTokens(normalized: string): string[] {
  const all = normalized.split(" ").filter(Boolean);
  const filtered = all.filter((token) => !PERSIAN_STOPWORDS.has(token));
  return filtered.length > 0 ? filtered : all;
}

function buildBigrams(text: string): string[] {
  if (text.length < 2) return text ? [text] : [];
  const bigrams: string[] = [];
  for (let i = 0; i < text.length - 1; i++) {
    bigrams.push(text.slice(i, i + 2));
  }
  return bigrams;
}

function computeTokenDice(tokensA: string[], tokensB: string[]): number {
  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  if (setA.size === 0 || setB.size === 0) return 0;

  let overlap = 0;
  for (const token of setA) {
    if (setB.has(token)) overlap++;
  }
  return (2 * overlap) / (setA.size + setB.size);
}

function computeBigramDice(textA: string, textB: string): number {
  const bigramsA = buildBigrams(textA);
  const bigramsB = buildBigrams(textB);
  if (bigramsA.length === 0 || bigramsB.length === 0) return 0;

  const countsB = new Map<string, number>();
  for (const bg of bigramsB) {
    countsB.set(bg, (countsB.get(bg) ?? 0) + 1);
  }

  let overlap = 0;
  for (const bg of bigramsA) {
    const remaining = countsB.get(bg) ?? 0;
    if (remaining > 0) {
      overlap++;
      countsB.set(bg, remaining - 1);
    }
  }
  return (2 * overlap) / (bigramsA.length + bigramsB.length);
}

/**
 * Computes a normalized Persian/bilingual similarity score in [0, 1] using
 * stopword-filtered token Dice combined with character bigram Dice.
 */
export function computePersianSimilarity(a: string, b: string): number {
  const na = normalizePersianText(a);
  const nb = normalizePersianText(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;

  const tokensA = getContentTokens(na);
  const tokensB = getContentTokens(nb);
  const tokenDice = computeTokenDice(tokensA, tokensB);
  const bigramDice = computeBigramDice(tokensA.join(" "), tokensB.join(" "));

  return Math.min(1, Math.max(0, 0.4 * tokenDice + 0.6 * bigramDice));
}

function resolveGroundedBit(
  suggestedBitName: string | null | undefined,
  ctx: GroundedContext,
  warnings: string[],
  taskLabel: string
): GroundedBit {
  const rawName = typeof suggestedBitName === "string" ? suggestedBitName.trim() : "";
  if (!rawName) {
    return ctx.primaryBit;
  }

  const exact = ctx.allBits.find((b) => b.name.trim() === rawName);
  if (exact) return exact;

  const normalizedRaw = normalizePersianText(rawName);
  const normalizedMatch = ctx.allBits.find(
    (b) => normalizePersianText(b.name) === normalizedRaw
  );
  if (normalizedMatch) return normalizedMatch;

  warnings.push(
    `بیت پیشنهادی «${rawName}» برای تسک «${taskLabel}» معتبر نبود و به «${ctx.primaryBit.name}» بازگردانده شد.`
  );
  return ctx.primaryBit;
}

function resolveGroundedMember(
  suggestedAssigneeName: string | null | undefined,
  members: GroundedMember[],
  warnings: string[],
  taskLabel: string
): GroundedMember | null {
  const rawName =
    typeof suggestedAssigneeName === "string" ? suggestedAssigneeName.trim() : "";
  if (!rawName) return null;

  const exact = members.find((m) => m.fullName.trim() === rawName);
  if (exact) return exact;

  const normalizedRaw = normalizePersianText(rawName);
  const normalizedMatch = members.find(
    (m) => normalizePersianText(m.fullName) === normalizedRaw
  );
  if (normalizedMatch) return normalizedMatch;

  warnings.push(
    `مسئول پیشنهادی «${rawName}» برای تسک «${taskLabel}» در فهرست اعضای مجاز یافت نشد و null شد.`
  );
  return null;
}

function normalizeCollaborationMode(
  rawMode: ProposedTask["collaborationMode"],
  resolvedBit: GroundedBit,
  task: Pick<ProposedTask, "title" | "description" | "subtasks">,
  ctx: GroundedContext,
  warnings: string[]
): NonNullable<ProposedTask["collaborationMode"]> {
  const mode: NonNullable<ProposedTask["collaborationMode"]> =
    rawMode && VALID_COLLAB_MODES.has(rawMode) ? rawMode : "internal";

  if (!ctx.hasBitMedia) {
    if (mode !== "internal") {
      warnings.push(
        `BitMedia در این انجمن موجود نیست؛ حالت همکاری تسک «${task.title}» از «${mode}» به «internal» تغییر یافت.`
      );
    }
    return "internal";
  }

  const targetIsBitMedia = isBitMediaName(resolvedBit.name);
  const primaryIsBitMedia = isBitMediaName(ctx.primaryBit.name);
  const combinedText = `${task.title} ${task.description} ${task.subtasks.join(" ")}`;
  const normalizedText = normalizePersianText(combinedText);

  if (mode === "outsourcing" && !targetIsBitMedia) {
    warnings.push(
      `ناهماهنگی Model A در تسک «${task.title}»: collaborationMode="outsourcing" با بیت غیراز BitMedia («${resolvedBit.name}») تنظیم شده است.`
    );
  } else if (targetIsBitMedia && !primaryIsBitMedia && mode !== "outsourcing") {
    warnings.push(
      `ناهماهنگی Model A در تسک «${task.title}»: تسک ارجاع‌شده به BitMedia بهتر است collaborationMode="outsourcing" داشته باشد.`
    );
  } else if (mode === "mentorship") {
    const mentionsGuidance =
      /bitmedia|رسانه|مشورت|بازبینی|بازخورد|منتور|ویراستاری/.test(normalizedText);
    if ((targetIsBitMedia && !primaryIsBitMedia) || !mentionsGuidance) {
      warnings.push(
        `ناهماهنگی Model B در تسک «${task.title}»: در حالت mentorship مالکیت باید روی بیت مبدأ بماند و در شرح به مشورت/بازبینی اشاره شود.`
      );
    }
  } else if (
    mode === "internal" &&
    !targetIsBitMedia &&
    /bitmedia|برون سپاری/.test(normalizedText)
  ) {
    warnings.push(
      `احتمال نیاز به برون‌سپاری Model A در تسک «${task.title}»: در متن تسک به BitMedia اشاره شده اما collaborationMode="internal" است.`
    );
  }

  return mode;
}

/**
 * Deterministically validates, deduplicates, grounds, RBAC-scrubs, and
 * topologically clamps AI-proposed tasks against GroundedContext.
 */
export function validateAndGroundTasks(
  rawTasks: ProposedTask[],
  ctx: GroundedContext,
  opts?: { isSecretary?: boolean; coordinatedBitIds?: string[] }
): ValidationReport {
  const warnings: string[] = [];
  const criticalViolations: string[] = [];

  const isSecretary = opts?.isSecretary === true;
  const coordinatedBitSet = new Set(
    opts?.coordinatedBitIds ?? [ctx.primaryBit.id]
  );

  let duplicateCount = 0;
  const surviving: ProposedTask[] = [];

  for (const raw of rawTasks) {
    const title = typeof raw.title === "string" ? raw.title.trim() : "";
    if (!title) {
      warnings.push("یک تسک بدون عنوان حذف شد.");
      continue;
    }

    const matchedExisting = ctx.existingTaskTitles.find(
      (existing) =>
        computePersianSimilarity(title, existing) >= DUPLICATE_SIMILARITY_THRESHOLD
    );
    if (matchedExisting) {
      duplicateCount++;
      warnings.push(
        `تسک تکراری «${title}» به دلیل شباهت با تسک موجود «${matchedExisting}» حذف شد.`
      );
      continue;
    }

    const matchedSibling = surviving.find(
      (kept) =>
        computePersianSimilarity(title, kept.title) >= DUPLICATE_SIMILARITY_THRESHOLD
    );
    if (matchedSibling) {
      duplicateCount++;
      warnings.push(
        `تسک تکراری «${title}» به دلیل هم‌پوشانی با تسک «${matchedSibling.title}» حذف شد.`
      );
      continue;
    }

    const description =
      typeof raw.description === "string" ? raw.description.trim() : "";
    const subtasks = Array.isArray(raw.subtasks)
      ? raw.subtasks.map((s) => String(s).trim()).filter(Boolean)
      : [];
    const priority: TaskPriority = VALID_PRIORITIES.has(raw.priority)
      ? raw.priority
      : "normal";

    const resolvedBit = resolveGroundedBit(
      raw.suggestedBitName,
      ctx,
      warnings,
      title
    );

    let suggestedAssigneeId: string | null = null;
    let suggestedAssigneeName: string | null = null;

    if (!isSecretary && !coordinatedBitSet.has(resolvedBit.id)) {
      if (raw.suggestedAssigneeName || raw.suggestedAssigneeId) {
        warnings.push(
          `مسئول پیشنهادی تسک «${title}» برای بیت برون‌سپاری‌شده «${resolvedBit.name}» به دلیل محدودیت دسترسی کوردینیتور حذف (null) شد.`
        );
      }
    } else {
      const groundedMember = resolveGroundedMember(
        raw.suggestedAssigneeName,
        ctx.members,
        warnings,
        title
      );
      if (groundedMember) {
        suggestedAssigneeId = groundedMember.id;
        suggestedAssigneeName = groundedMember.fullName;
      }
    }

    const collaborationMode = normalizeCollaborationMode(
      raw.collaborationMode,
      resolvedBit,
      { title, description, subtasks },
      ctx,
      warnings
    );

    surviving.push({
      tempId: typeof raw.tempId === "string" ? raw.tempId.trim() : "",
      title,
      description,
      suggestedBitId: resolvedBit.id,
      suggestedBitName: resolvedBit.name,
      suggestedAssigneeId,
      suggestedAssigneeName,
      collaborationMode,
      priority,
      relativeDaysFromNow: raw.relativeDaysFromNow,
      dependsOnTempId:
        typeof raw.dependsOnTempId === "string" && raw.dependsOnTempId.trim()
          ? raw.dependsOnTempId.trim()
          : null,
      subtasks,
    });
  }

  // Ensure unique non-empty tempIds before indexing dependencies
  const tempIdToIndex = new Map<string, number>();
  for (let i = 0; i < surviving.length; i++) {
    let tempId = surviving[i].tempId;
    if (!tempId || tempIdToIndex.has(tempId)) {
      let suffix = i + 1;
      while (tempIdToIndex.has(`t${suffix}`)) suffix++;
      tempId = `t${suffix}`;
      surviving[i].tempId = tempId;
    }
    tempIdToIndex.set(tempId, i);
  }

  const maxDays = Math.max(
    1,
    Math.round(
      Number.isFinite(ctx.maxDeadlineDays) ? ctx.maxDeadlineDays : 60
    )
  );
  let inversionCount = 0;

  for (let i = 0; i < surviving.length; i++) {
    const task = surviving[i];
    const rawDays = task.relativeDaysFromNow;

    if (typeof rawDays !== "number" || !Number.isFinite(rawDays)) {
      task.relativeDaysFromNow = 1;
      warnings.push(
        `بازه زمانی نامعتبر برای تسک «${task.title}» به ۱ روز تنظیم شد.`
      );
    } else {
      const clamped = Math.max(1, Math.min(maxDays, Math.round(rawDays)));
      if (clamped !== rawDays) {
        warnings.push(
          `بازه زمانی تسک «${task.title}» از ${rawDays} به ${clamped} روز محدود شد.`
        );
      }
      task.relativeDaysFromNow = clamped;
    }

    if (task.dependsOnTempId !== null) {
      const depIdx = tempIdToIndex.get(task.dependsOnTempId);
      if (depIdx === undefined || depIdx >= i) {
        if (depIdx !== undefined && depIdx >= i) {
          inversionCount++;
        }
        warnings.push(
          `وابستگی نامعتبر یا چرخه‌ای «${task.dependsOnTempId}» در تسک «${task.title}» حذف شد.`
        );
        task.dependsOnTempId = null;
      } else {
        const prereqDays = surviving[depIdx].relativeDaysFromNow;
        if (task.relativeDaysFromNow < prereqDays) {
          inversionCount++;
          warnings.push(
            `زمان‌بندی تسک «${task.title}» (${task.relativeDaysFromNow} روز) کمتر از پیش‌نیاز بود و به ${prereqDays} روز افزایش یافت.`
          );
          task.relativeDaysFromNow = prereqDays;
        }
      }
    }
  }

  if (surviving.length === 0) {
    criticalViolations.push(
      "هیچ تسک معتبری پس از فیلتر تکراری‌ها باقی نماند."
    );
  }
  if (duplicateCount >= 2) {
    criticalViolations.push(
      `تعداد ${duplicateCount} تسک تکراری یا هم‌معنی با تسک‌های موجود شناسایی شد.`
    );
  }
  if (inversionCount >= 2) {
    criticalViolations.push(
      `تعداد ${inversionCount} وارونگی بحرانی در ترتیب وابستگی یا زمان‌بندی تسک‌ها رخ داده است.`
    );
  }

  return {
    tasks: surviving,
    warnings,
    criticalViolations,
    needsRepair: criticalViolations.length > 0,
  };
}
