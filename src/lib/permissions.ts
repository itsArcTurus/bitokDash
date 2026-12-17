import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  associationMemberships,
  bitMemberships,
  bits,
  tagMentors,
  tags,
  terms,
} from "@/db/schema";
import type { AssociationRole, BitRole } from "./constants";

export interface TaskVisibilityInput {
  bitId: string;
  assigneeId: string | null;
  tags?: Array<{ id: string }>;
}

export interface EffectivePermissions {
  associationRole: AssociationRole;
  isSecretary: boolean;
  /** عضو حلقه اصلی: دبیر، عضو حلقه اصلی انجمن، یا کوردینیتور هر بیت */
  isCoreCircle: boolean;
  /** نقش پایه: عضو انجمن بودن */
  isAssociationMember: boolean;
  coordinatedBitIds: string[];
  memberBitIds: string[];
  mentorBitIds: string[];
  /** شناسه‌های تگ‌هایی که کاربر به عنوان منتور مسئول آن‌هاست */
  mentorTagIds: string[];
  /** شناسه‌های اعضای حلقه اصلی انجمن برای تشخیص تسک‌های حلقه اصلی */
  coreCircleUserIds: string[];

  // مجوزهای مشاهده و شفافیت (سطح انجمن، حلقه اصلی، بیت و تیم منتور)
  canViewAssociationOverview: boolean;
  canViewAllTasks: boolean;
  canViewTask: (task: TaskVisibilityInput, userId: string) => boolean;
  canViewAnyWorkload: boolean;
  canViewWorkloadForBit: (bitId: string) => boolean;
  canViewMeetings: boolean;

  // مجوزهای مدیریتی سطح انجمن (مخصوص دبیر)
  canManageBits: boolean;
  canManageTerms: boolean;
  canManageInvites: boolean;

  // مجوزهای مدیریتی سطح بیت (دبیر + کوردینیتور؛ منتور مدیریت ساختار و اعضا ندارد)
  canCreateAnyMeeting: boolean;
  canManageMeetings: (bitId: string | null) => boolean;
  canManageBitMembers: (bitId: string) => boolean;
  canManageTags: (bitId: string | null) => boolean;
  canManageTagTeam: (tagId: string, bitId: string | null) => boolean;
  canCreateTaskInBit: (bitId: string) => boolean;
  canCreateTaskInTag: (bitId: string, tagIds?: string[]) => boolean;
  canAssignOrEditTask: (bitId: string) => boolean;
  canEditTask: (
    task: { bitId: string; assigneeId: string | null; tags?: Array<{ id: string }> },
    userId: string
  ) => boolean;
  canResolvePauseRequest: (bitId: string) => boolean;
  canCancelTask: (bitId: string) => boolean;
  canRestoreTask: (bitId: string) => boolean;

  // مجوزهای اجرایی و نظارتی تسک (تجمعی: مسئول تسک، کوردینیتور بیت، یا دبیر)
  canCompleteOrRequestPauseTask: (
    task: { bitId: string; assigneeId: string | null; tags?: Array<{ id: string }> },
    userId: string
  ) => boolean;
  /** طبق قانون سامانه: واگذاری تسک بدون مسئول فقط در اختیار دبیر و کوردینیتور است */
  canClaimUnassignedTask: (task: {
    bitId: string;
    assigneeId: string | null;
  }) => boolean;
  /** ثبت کامنت و بازخورد تخصصی: دبیر، کوردینیتور، عضو بیت و منتور (عضو انجمنِ بدون نقش در بیت فقط مشاهده‌گر است) */
  canCommentOnTask: (bitId: string) => boolean;
}

export function resolveEffectivePermissions(input: {
  associationRole: AssociationRole;
  bitMemberships: Array<{ bitId: string; role: BitRole }>;
  mentorTagIds?: string[];
  coreCircleUserIds?: string[];
}): EffectivePermissions {
  const isSecretary = input.associationRole === "secretary";
  const isAssociationMember = true;

  const coordinatedBitIds: string[] = [];
  const memberBitIds: string[] = [];
  const mentorBitIds: string[] = [];

  // قانون طلایی تجمعی بودن نقش‌ها
  for (const bm of input.bitMemberships) {
    if (bm.role === "coordinator") {
      if (!coordinatedBitIds.includes(bm.bitId)) coordinatedBitIds.push(bm.bitId);
    } else if (bm.role === "member") {
      if (!memberBitIds.includes(bm.bitId)) memberBitIds.push(bm.bitId);
    } else if (bm.role === "mentor") {
      if (!mentorBitIds.includes(bm.bitId)) mentorBitIds.push(bm.bitId);
    }
  }

  const isCoreCircle =
    isSecretary ||
    input.associationRole === "core_member" ||
    coordinatedBitIds.length > 0;

  const mentorTagIds = Array.from(new Set(input.mentorTagIds ?? []));
  const coreCircleUserIds = Array.from(new Set(input.coreCircleUserIds ?? []));

  const coordSet = new Set(coordinatedBitIds);
  const memberSet = new Set(memberBitIds);
  const mentorSet = new Set(mentorBitIds);
  const mentorTagSet = new Set(mentorTagIds);
  const coreCircleSet = new Set(coreCircleUserIds);

  return {
    associationRole: input.associationRole,
    isSecretary,
    isCoreCircle,
    isAssociationMember,
    coordinatedBitIds,
    memberBitIds,
    mentorBitIds,
    mentorTagIds,
    coreCircleUserIds,

    // نمودارهای وضع کلی انجمن و جلسات برای اعضای حلقه اصلی (دبیر، کوردینیتور، عضو حلقه اصلی)
    canViewAssociationOverview: isCoreCircle,
    canViewAllTasks: isSecretary,
    canViewMeetings: isCoreCircle,

    // سلسله‌مراتب دیده شدن تسک‌ها بر اساس نقش (تجمعی)
    canViewTask: (task, userId) => {
      // ۱. دبیر: همه تسک‌های کل انجمن
      if (isSecretary) return true;
      // ۲. تسک‌های محول‌شده به خود فرد (برای همه نقش‌ها: عضو عادی، عضو بیت، منتور، حلقه اصلی)
      if (task.assigneeId === userId) return true;
      // ۳. کوردینیتور: تمام تسک‌های بیتِ تحت مدیریت خودش
      if (coordSet.has(task.bitId)) return true;
      // ۴. عضو حلقه اصلی (و کوردینیتور و دبیر): تسک‌های تمام اعضای حلقه اصلی (نه بیت‌های زیرمجموعه)
      if (
        isCoreCircle &&
        task.assigneeId !== null &&
        coreCircleSet.has(task.assigneeId)
      ) {
        return true;
      }
      // ۵. منتور: تسک‌های تیم/تگ خودش (تجمعی با نقش‌های دیگر)
      if (
        mentorTagSet.size > 0 &&
        task.tags?.some((tg) => mentorTagSet.has(tg.id))
      ) {
        return true;
      }
      return false;
    },

    // آمار عملکرد و بار کاری فقط برای دبیر و کوردینیتور بیت مربوطه (جلوگیری از قضاوت نادرست)
    canViewAnyWorkload: isSecretary || coordinatedBitIds.length > 0,
    canViewWorkloadForBit: (bitId) => isSecretary || coordSet.has(bitId),

    // مدیریت کلان انجمن (دبیر)
    canManageBits: isSecretary,
    canManageTerms: isSecretary,
    canManageInvites: isSecretary,

    // مدیریت عملیاتی بیت و زیربخش (محدود به دبیر و کوردینیتور؛ منتور ساختار تیم را تغییر نمی‌دهد)
    canCreateAnyMeeting: isSecretary || coordinatedBitIds.length > 0,
    canManageMeetings: (bitId) =>
      isSecretary || (bitId !== null && coordSet.has(bitId)),
    canManageBitMembers: (bitId) => isSecretary || coordSet.has(bitId),
    canManageTags: (bitId) =>
      isSecretary || (bitId !== null && coordSet.has(bitId)),
    canManageTagTeam: (_tagId, bitId) =>
      isSecretary || (bitId !== null && coordSet.has(bitId)),
    canCreateTaskInBit: (bitId) => isSecretary || coordSet.has(bitId),
    canCreateTaskInTag: (bitId) => isSecretary || coordSet.has(bitId),
    canAssignOrEditTask: (bitId) => isSecretary || coordSet.has(bitId),
    canEditTask: (task) => isSecretary || coordSet.has(task.bitId),
    canResolvePauseRequest: (bitId) => isSecretary || coordSet.has(bitId),
    canCancelTask: (bitId) => isSecretary || coordSet.has(bitId),
    canRestoreTask: (bitId) => isSecretary || coordSet.has(bitId),

    // اجرا و تکمیل تسک (فقط مجریِ خود تسک، کوردینیتور بیت، یا دبیر — منتور اختیار تکمیل خودکار تسک دیگران را ندارد)
    canCompleteOrRequestPauseTask: (task, userId) =>
      isSecretary ||
      coordSet.has(task.bitId) ||
      task.assigneeId === userId,

    // واگذاری تسک بدون مسئول محدود به دبیر و کوردینیتور
    canClaimUnassignedTask: (task) =>
      task.assigneeId === null && (isSecretary || coordSet.has(task.bitId)),

    // کامنت و بازخورد تخصصی (دبیر، کوردینیتور، عضو بیت و منتور؛ عضو ساده انجمن بدون عضویت بیت فقط Read-Only است)
    canCommentOnTask: (bitId) =>
      isSecretary ||
      coordSet.has(bitId) ||
      memberSet.has(bitId) ||
      mentorSet.has(bitId),
  };
}

export async function getUserPermissions(
  userId: string,
  associationId: string
): Promise<EffectivePermissions | null> {
  const [assocMembership] = await db
    .select()
    .from(associationMemberships)
    .where(
      and(
        eq(associationMemberships.userId, userId),
        eq(associationMemberships.associationId, associationId)
      )
    );

  if (!assocMembership) return null;

  const [userBits, coreAssocMembers, coordMembers] = await Promise.all([
    db
      .select({
        bitId: bitMemberships.bitId,
        role: bitMemberships.role,
      })
      .from(bitMemberships)
      .innerJoin(bits, eq(bits.id, bitMemberships.bitId))
      .where(
        and(
          eq(bitMemberships.userId, userId),
          eq(bits.associationId, associationId)
        )
      ),
    db
      .select({ userId: associationMemberships.userId })
      .from(associationMemberships)
      .where(
        and(
          eq(associationMemberships.associationId, associationId),
          inArray(associationMemberships.role, ["secretary", "core_member"])
        )
      ),
    db
      .select({ userId: bitMemberships.userId })
      .from(bitMemberships)
      .innerJoin(bits, eq(bits.id, bitMemberships.bitId))
      .where(
        and(
          eq(bits.associationId, associationId),
          eq(bitMemberships.role, "coordinator")
        )
      ),
  ]);

  let mentorTagIds: string[] = [];
  try {
    const mentorTagRows = await db
      .select({ tagId: tagMentors.tagId })
      .from(tagMentors)
      .innerJoin(tags, eq(tags.id, tagMentors.tagId))
      .where(
        and(
          eq(tagMentors.userId, userId),
          eq(tags.associationId, associationId)
        )
      );
    mentorTagIds = mentorTagRows.map((r) => r.tagId);
  } catch {
    mentorTagIds = [];
  }

  const coreCircleUserIds = Array.from(
    new Set([
      ...coreAssocMembers.map((m) => m.userId),
      ...coordMembers.map((m) => m.userId),
    ])
  );

  return resolveEffectivePermissions({
    associationRole: assocMembership.role,
    bitMemberships: userBits,
    mentorTagIds,
    coreCircleUserIds,
  });
}

export async function assertTermWritable(termId: string) {
  const [term] = await db.select().from(terms).where(eq(terms.id, termId));
  if (!term) {
    throw new Error("دوره انتخاب‌شده یافت نشد");
  }
  if (!term.isActive) {
    throw new Error("این دوره بسته شده و فقط خواندنی است");
  }
  return term;
}