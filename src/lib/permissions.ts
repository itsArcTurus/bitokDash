import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { associationMemberships, bitMemberships, bits, terms } from "@/db/schema";
import type { AssociationRole, BitRole } from "./constants";

export interface EffectivePermissions {
  associationRole: AssociationRole;
  isSecretary: boolean;
  /** نقش پایه: عضو انجمن بودن (دسترسی مشاهده کل انجمن برای همه اعضا برقرار است) */
  isAssociationMember: boolean;
  coordinatedBitIds: string[];
  memberBitIds: string[];
  mentorBitIds: string[];

  // مجوزهای مشاهده و شفافیت (سطح انجمن و بیت)
  canViewAssociationOverview: boolean;
  canViewAllTasks: boolean;
  canViewAnyWorkload: boolean;
  canViewWorkloadForBit: (bitId: string) => boolean;

  // مجوزهای مدیریتی سطح انجمن (مخصوص دبیر)
  canManageBits: boolean;
  canManageTerms: boolean;
  canManageInvites: boolean;

  // مجوزهای مدیریتی سطح بیت (دبیر + کوردینیتور بیت مربوطه)
  canCreateAnyMeeting: boolean;
  canManageMeetings: (bitId: string | null) => boolean;
  canManageBitMembers: (bitId: string) => boolean;
  canManageTags: (bitId: string | null) => boolean;
  canCreateTaskInBit: (bitId: string) => boolean;
  canAssignOrEditTask: (bitId: string) => boolean;
  canEditTask: (
    task: { bitId: string; assigneeId: string | null },
    userId: string
  ) => boolean;
  canResolvePauseRequest: (bitId: string) => boolean;
  canCancelTask: (bitId: string) => boolean;
  canRestoreTask: (bitId: string) => boolean;

  // مجوزهای اجرایی و نظارتی تسک (تجمعی بر اساس عضویت در بیت)
  canCompleteOrRequestPauseTask: (
    task: { bitId: string; assigneeId: string | null },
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
}): EffectivePermissions {
  const isSecretary = input.associationRole === "secretary";
  const isAssociationMember = true; // تمام کاربران دارای عضویت در انجمن این دسترسی پایه را دارند

  const coordinatedBitIds: string[] = [];
  const memberBitIds: string[] = [];
  const mentorBitIds: string[] = [];

  // قانون طلایی تجمعی بودن نقش‌ها: نقش‌های بیت به دسترسی پایه انجمن اضافه می‌شوند
  for (const bm of input.bitMemberships) {
    if (bm.role === "coordinator") {
      if (!coordinatedBitIds.includes(bm.bitId)) coordinatedBitIds.push(bm.bitId);
    } else if (bm.role === "member") {
      if (!memberBitIds.includes(bm.bitId)) memberBitIds.push(bm.bitId);
    } else if (bm.role === "mentor") {
      if (!mentorBitIds.includes(bm.bitId)) mentorBitIds.push(bm.bitId);
    }
  }

  const coordSet = new Set(coordinatedBitIds);
  const memberSet = new Set(memberBitIds);
  const mentorSet = new Set(mentorBitIds);

  return {
    associationRole: input.associationRole,
    isSecretary,
    isAssociationMember,
    coordinatedBitIds,
    memberBitIds,
    mentorBitIds,

    // شفافیت عمومی در سطح کل انجمن (پایان جزیره‌ای شدن بیت‌ها)
    canViewAssociationOverview: isAssociationMember,
    canViewAllTasks: isAssociationMember,

    // آمار عملکرد و بار کاری فقط برای دبیر و کوردینیتور بیت مربوطه (جلوگیری از قضاوت نادرست)
    canViewAnyWorkload: isSecretary || coordinatedBitIds.length > 0,
    canViewWorkloadForBit: (bitId) => isSecretary || coordSet.has(bitId),

    // مدیریت کلان انجمن (دبیر)
    canManageBits: isSecretary,
    canManageTerms: isSecretary,
    canManageInvites: isSecretary,

    // مدیریت عملیاتی بیت (دبیر + کوردینیتور)
    canCreateAnyMeeting: isSecretary || coordinatedBitIds.length > 0,
    canManageMeetings: (bitId) =>
      isSecretary || (bitId !== null && coordSet.has(bitId)),
    canManageBitMembers: (bitId) => isSecretary || coordSet.has(bitId),
    canManageTags: (bitId) =>
      isSecretary || (bitId !== null && coordSet.has(bitId)),
    canCreateTaskInBit: (bitId) => isSecretary || coordSet.has(bitId),
    canAssignOrEditTask: (bitId) => isSecretary || coordSet.has(bitId),
    canEditTask: (task) => isSecretary || coordSet.has(task.bitId),
    canResolvePauseRequest: (bitId) => isSecretary || coordSet.has(bitId),
    canCancelTask: (bitId) => isSecretary || coordSet.has(bitId),
    canRestoreTask: (bitId) => isSecretary || coordSet.has(bitId),

    // اجرا و تکمیل تسک (فقط مجری تسک در آن بیت، کوردینیتور بیت، یا دبیر — منتور اجازه تغییر وضعیت ندارد)
    canCompleteOrRequestPauseTask: (task, userId) =>
      isSecretary ||
      coordSet.has(task.bitId) ||
      (memberSet.has(task.bitId) && task.assigneeId === userId),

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

  const userBits = await db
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
    );

  return resolveEffectivePermissions({
    associationRole: assocMembership.role,
    bitMemberships: userBits,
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