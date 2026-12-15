export const TASK_STATUSES = [
  "in_progress",
  "pause_requested",
  "blocked",
  "completed",
  "cancelled",
] as const;

export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_PRIORITIES = ["low", "normal", "high"] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const ASSOCIATION_ROLES = ["secretary", "member"] as const;
export type AssociationRole = (typeof ASSOCIATION_ROLES)[number];

export const BIT_ROLES = ["coordinator", "member", "mentor"] as const;
export type BitRole = (typeof BIT_ROLES)[number];

export const COMMENT_KINDS = [
  "comment",
  "progress",
  "pause_request",
  "blocker",
  "cancel",
  "system",
] as const;
export type CommentKind = (typeof COMMENT_KINDS)[number];

export const NOTIFICATION_TYPES = [
  "assigned",
  "comment",
  "pause_requested",
  "request_resolved",
  "unblocked",
  "overdue",
  "meeting",
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const MEETING_AUDIENCE_TYPES = [
  "association",
  "bit",
  "custom",
] as const;
export type MeetingAudienceType = (typeof MEETING_AUDIENCE_TYPES)[number];

export const BLOCK_CATEGORIES = [
  { id: "task_dependency", label: "وابستگی به تسک دیگر" },
  { id: "external_university", label: "وابستگی بیرونی / دانشگاه" },
  { id: "resource_shortage", label: "کمبود منابع یا دسترسی" },
  { id: "awaiting_approval", label: "منتظر تأیید یا بازخورد" },
  { id: "other", label: "سایر موارد" },
] as const;

export const PAUSE_CATEGORIES = [
  { id: "time_conflict", label: "تداخل زمانی / امتحانات" },
  { id: "unclear_scope", label: "ابهام در شرح یا نیازمندی" },
  { id: "blocker_hit", label: "برخورد به مانع جدی" },
  { id: "personal_capacity", label: "محدودیت ظرفیت فردی" },
  { id: "other", label: "سایر دلایل" },
] as const;

export const CANCEL_CATEGORIES = [
  { id: "no_longer_needed", label: "عدم موضوعیت / تغییر برنامه" },
  { id: "duplicate", label: "تکراری بودن تسک" },
  { id: "merged_elsewhere", label: "ادغام در تسک دیگر" },
  { id: "budget_or_policy", label: "محدودیت اجرایی یا بودجه" },
  { id: "other", label: "سایر دلایل" },
] as const;

export const TASK_STATUS_META: Record<
  TaskStatus,
  {
    label: string;
    shortLabel: string;
    description: string;
    pillClass: string;
    dotColor: string;
  }
> = {
  in_progress: {
    label: "در حال انجام",
    shortLabel: "در جریان",
    description: "تسک در حال اجراست",
    pillClass:
      "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800/70",
    dotColor: "#254EDB",
  },
  pause_requested: {
    label: "درخواست وقفه / انصراف",
    shortLabel: "درخواست وقفه",
    description: "منتظر تصمیم‌گیری کوردینیتور یا دبیر",
    pillClass:
      "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70",
    dotColor: "#B45309",
  },
  blocked: {
    label: "متوقف‌شده",
    shortLabel: "متوقف",
    description: "به دلیل تسک دیگر یا مانع بیرونی متوقف است",
    pillClass:
      "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/70",
    dotColor: "#BE123C",
  },
  completed: {
    label: "تکمیل‌شده",
    shortLabel: "تکمیل",
    description: "کار به پایان رسیده است",
    pillClass:
      "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70",
    dotColor: "#047857",
  },
  cancelled: {
    label: "لغوشده",
    shortLabel: "لغو",
    description: "دیگر موضوعیت ندارد و لغو شده است",
    pillClass:
      "bg-stone-100 text-stone-600 border-stone-200 dark:bg-stone-800/70 dark:text-stone-300 dark:border-stone-700",
    dotColor: "#57534E",
  },
};

export const PRIORITY_META: Record<
  TaskPriority,
  { label: string; pillClass: string; weight: number }
> = {
  low: {
    label: "کم",
    pillClass:
      "bg-stone-100 text-stone-600 border-stone-200 dark:bg-stone-800 dark:text-stone-300 dark:border-stone-700",
    weight: 1,
  },
  normal: {
    label: "عادی",
    pillClass:
      "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800/60",
    weight: 2,
  },
  high: {
    label: "زیاد",
    pillClass:
      "bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/50 dark:text-orange-300 dark:border-orange-800/60",
    weight: 3,
  },
};

export const ROLE_LABELS = {
  secretary: "دبیر انجمن",
  coordinator: "کوردینیتور",
  member: "عضو بیت",
  mentor: "منتور",
  association_member: "عضو انجمن",
} as const;

export const OVERLOAD_THRESHOLDS = {
  activeTasks: 5,
  overdueTasks: 2,
} as const;

export function getCategoryLabel(
  kind: "block" | "pause" | "cancel",
  id: string | null | undefined
): string {
  if (!id) return "نامشخص";
  const list =
    kind === "block"
      ? BLOCK_CATEGORIES
      : kind === "pause"
        ? PAUSE_CATEGORIES
        : CANCEL_CATEGORIES;
  return list.find((c) => c.id === id)?.label ?? id;
}
