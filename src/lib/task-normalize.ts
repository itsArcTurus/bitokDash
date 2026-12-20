import { formatRelativeJalali } from "./jalali";
import type { HydratedTask } from "./task-queries";

/**
 * Normalizes raw v2 API / DB task objects into the `HydratedTask` shape consumed
 * by shared table/card UI components without injecting hardcoded demo defaults.
 */
export function normalizeTaskForUi(
  raw: Record<string, unknown>,
  termId = ""
): HydratedTask {
  const deadline =
    (raw.deadline as string | null) ?? (raw.dueAt as string | null) ?? null;
  const rawStatus = String(raw.status ?? "in_progress");
  const mappedStatus: HydratedTask["status"] =
    rawStatus === "paused"
      ? "blocked"
      : rawStatus === "unassigned"
        ? "in_progress"
        : (rawStatus as HydratedTask["status"]);
  const eventId = raw.eventId as string | undefined;
  const eventTitle = raw.eventTitle as string | undefined;
  const fallbackNow = new Date().toISOString();

  return {
    id: String(raw.id ?? ""),
    associationId: String(raw.associationId ?? ""),
    termId: String(raw.termId ?? termId),
    bitId: String(raw.bitId ?? eventId ?? ""),
    bitName: String(raw.bitName ?? eventTitle ?? "انجمن"),
    bitColor: String(raw.bitColor ?? "#254EDB"),
    title: String(raw.title ?? ""),
    description: String(raw.description ?? ""),
    status: mappedStatus,
    priority: (raw.priority as HydratedTask["priority"]) ?? "normal",
    assigneeId: (raw.assigneeId as string | null) ?? null,
    assigneeName: (raw.assigneeName as string | null) ?? null,
    assigneeAvatarColor: (raw.assigneeAvatarColor as string | null) ?? "#254EDB",
    creatorId: String(raw.creatorId ?? raw.createdById ?? ""),
    creatorName: String(raw.creatorName ?? "سیستم"),
    deadline,
    relativeDeadline:
      (raw.relativeDeadline as HydratedTask["relativeDeadline"]) ??
      formatRelativeJalali(deadline),
    completedAt: (raw.completedAt as string | null) ?? null,
    blockedByTaskId: (raw.blockedByTaskId as string | null) ?? null,
    blockedByTaskTitle: (raw.blockedByTaskTitle as string | null) ?? null,
    blockedByTaskStatus: (raw.blockedByTaskStatus as HydratedTask["blockedByTaskStatus"]) ?? null,
    blockingCleared: Boolean(raw.blockingCleared ?? true),
    blockingDependentsCount: Number(raw.blockingDependentsCount ?? 0),
    blockCategory: (raw.blockCategory as HydratedTask["blockCategory"]) ?? null,
    blockReason: (raw.blockReason as string | null) ?? null,
    pauseCategory: (raw.pauseCategory as HydratedTask["pauseCategory"]) ?? null,
    pauseReason: (raw.pauseReason as string | null) ?? null,
    cancelCategory: (raw.cancelCategory as HydratedTask["cancelCategory"]) ?? null,
    cancelReason: (raw.cancelReason as string | null) ?? null,
    position: Number(raw.position ?? 0),
    deletedAt: (raw.deletedAt as string | null) ?? null,
    createdAt: String(raw.createdAt ?? fallbackNow),
    updatedAt: String(raw.updatedAt ?? fallbackNow),
    tags: Array.isArray(raw.tags)
      ? (raw.tags as HydratedTask["tags"])
      : eventId && eventTitle
        ? [{ id: eventId, name: eventTitle, color: "#254EDB" }]
        : [],
    subtasksTotal: Number(raw.subtasksTotal ?? 0),
    subtasksDone: Number(raw.subtasksDone ?? 0),
    commentsCount: Number(raw.commentsCount ?? 0),
    dependsOnTaskIds: Array.isArray(raw.dependsOnTaskIds)
      ? (raw.dependsOnTaskIds as string[])
      : [],
    dependentTaskIds: Array.isArray(raw.dependentTaskIds)
      ? (raw.dependentTaskIds as string[])
      : [],
  };
}
