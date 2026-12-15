import { and, desc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { db } from "@/db";
import {
  bits,
  comments,
  subtasks,
  tags,
  taskDependencies,
  tasks,
  taskTags,
  users,
} from "@/db/schema";
import { formatRelativeJalali } from "./jalali";

export interface HydratedTask {
  id: string;
  associationId: string;
  termId: string;
  bitId: string;
  bitName: string;
  bitColor: string;
  title: string;
  description: string;
  status:
    | "in_progress"
    | "pause_requested"
    | "blocked"
    | "completed"
    | "cancelled";
  priority: "low" | "normal" | "high";
  assigneeId: string | null;
  assigneeName: string | null;
  assigneeAvatarColor: string | null;
  creatorId: string;
  creatorName: string;
  deadline: string | null;
  relativeDeadline: ReturnType<typeof formatRelativeJalali>;
  completedAt: string | null;
  blockedByTaskId: string | null;
  blockedByTaskTitle: string | null;
  blockedByTaskStatus: string | null;
  blockingCleared: boolean;
  blockingDependentsCount: number;
  blockCategory: string | null;
  blockReason: string | null;
  pauseCategory: string | null;
  pauseReason: string | null;
  cancelCategory: string | null;
  cancelReason: string | null;
  position: number;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  tags: Array<{ id: string; name: string; color: string }>;
  subtasksTotal: number;
  subtasksDone: number;
  commentsCount: number;
  dependsOnTaskIds: string[];
  dependentTaskIds: string[];
}

export async function getHydratedTasks(opts: {
  associationId: string;
  termId?: string | null;
  includeDeleted?: boolean;
  onlyDeleted?: boolean;
}): Promise<HydratedTask[]> {
  const conditions = [eq(tasks.associationId, opts.associationId)];
  if (opts.termId) conditions.push(eq(tasks.termId, opts.termId));
  if (opts.onlyDeleted) {
    conditions.push(isNotNull(tasks.deletedAt));
  } else if (!opts.includeDeleted) {
    conditions.push(isNull(tasks.deletedAt));
  }

  const rawTasks = await db
    .select()
    .from(tasks)
    .where(and(...conditions))
    .orderBy(desc(tasks.updatedAt));

  if (rawTasks.length === 0) return [];

  const assocBits = await db
    .select()
    .from(bits)
    .where(eq(bits.associationId, opts.associationId));
  const bitMap = new Map(assocBits.map((b) => [b.id, b]));

  const allUsers = await db
    .select({
      id: users.id,
      fullName: users.fullName,
      avatarColor: users.avatarColor,
    })
    .from(users);
  const userMap = new Map(allUsers.map((u) => [u.id, u]));

  const taskIds = rawTasks.map((t) => t.id);

  const rawTaskTags = await db
    .select({
      taskId: taskTags.taskId,
      tagId: tags.id,
      tagName: tags.name,
      tagColor: tags.color,
    })
    .from(taskTags)
    .innerJoin(tags, eq(tags.id, taskTags.tagId))
    .where(inArray(taskTags.taskId, taskIds));

  const rawSubtasks = await db
    .select({
      taskId: subtasks.taskId,
      isCompleted: subtasks.isCompleted,
    })
    .from(subtasks)
    .where(inArray(subtasks.taskId, taskIds));

  const rawComments = await db
    .select({
      taskId: comments.taskId,
    })
    .from(comments)
    .where(inArray(comments.taskId, taskIds));

  let rawDependencies: Array<{ taskId: string; dependsOnTaskId: string }> = [];
  try {
    rawDependencies = await db
      .select({
        taskId: taskDependencies.taskId,
        dependsOnTaskId: taskDependencies.dependsOnTaskId,
      })
      .from(taskDependencies)
      .where(inArray(taskDependencies.taskId, taskIds));
  } catch {
    rawDependencies = [];
  }

  // Build map across all term tasks (even completed blockers) for blocker resolution
  const rawTaskMap = new Map(rawTasks.map((t) => [t.id, t]));
  const dependentsCountMap = new Map<string, number>();
  const dependsOnMap = new Map<string, Set<string>>();
  const dependentsIdMap = new Map<string, Set<string>>();

  const registerDep = (taskId: string, prereqId: string) => {
    if (!taskId || !prereqId || taskId === prereqId) return;
    if (!dependsOnMap.has(taskId)) dependsOnMap.set(taskId, new Set());
    dependsOnMap.get(taskId)!.add(prereqId);
    if (!dependentsIdMap.has(prereqId)) dependentsIdMap.set(prereqId, new Set());
    dependentsIdMap.get(prereqId)!.add(taskId);
  };

  for (const dep of rawDependencies) {
    if (rawTaskMap.has(dep.dependsOnTaskId)) {
      registerDep(dep.taskId, dep.dependsOnTaskId);
    }
  }

  for (const t of rawTasks) {
    if (t.blockedByTaskId && !t.deletedAt) {
      registerDep(t.id, t.blockedByTaskId);
      if (t.status === "blocked") {
        dependentsCountMap.set(
          t.blockedByTaskId,
          (dependentsCountMap.get(t.blockedByTaskId) ?? 0) + 1
        );
      }
    }
  }

  const now = new Date();
  return rawTasks.map((t) => {
    const bit = bitMap.get(t.bitId);
    const assignee = t.assigneeId ? userMap.get(t.assigneeId) : undefined;
    const creator = userMap.get(t.creatorId);
    const blocker = t.blockedByTaskId ? rawTaskMap.get(t.blockedByTaskId) : undefined;
    const tSubs = rawSubtasks.filter((s) => s.taskId === t.id);
    const tTags = rawTaskTags
      .filter((l) => l.taskId === t.id)
      .map((l) => ({ id: l.tagId, name: l.tagName, color: l.tagColor }));
    const tCommentsCount = rawComments.filter((c) => c.taskId === t.id).length;

    const rel = formatRelativeJalali(t.deadline, now);
    const isActive =
      t.status === "in_progress" ||
      t.status === "pause_requested" ||
      t.status === "blocked";

    return {
      id: t.id,
      associationId: t.associationId,
      termId: t.termId,
      bitId: t.bitId,
      bitName: bit?.name ?? "بیت",
      bitColor: bit?.color ?? "#254EDB",
      title: t.title,
      description: t.description,
      status: t.status,
      priority: t.priority,
      assigneeId: t.assigneeId,
      assigneeName: assignee?.fullName ?? null,
      assigneeAvatarColor: assignee?.avatarColor ?? null,
      creatorId: t.creatorId,
      creatorName: creator?.fullName ?? "کاربر",
      deadline: t.deadline,
      relativeDeadline: {
        ...rel,
        // Completed or cancelled tasks shouldn't show overdue alarm
        isOverdue: isActive ? rel.isOverdue : false,
        tone: isActive ? rel.tone : "none",
      },
      completedAt: t.completedAt,
      blockedByTaskId: t.blockedByTaskId,
      blockedByTaskTitle: blocker?.title ?? null,
      blockedByTaskStatus: blocker?.status ?? null,
      blockingCleared:
        t.status === "blocked" &&
        Boolean(blocker && blocker.status === "completed"),
      blockingDependentsCount: dependentsCountMap.get(t.id) ?? 0,
      blockCategory: t.blockCategory,
      blockReason: t.blockReason,
      pauseCategory: t.pauseCategory,
      pauseReason: t.pauseReason,
      cancelCategory: t.cancelCategory,
      cancelReason: t.cancelReason,
      position: t.position,
      deletedAt: t.deletedAt,
      createdAt: t.createdAt,
      updatedAt: t.updatedAt,
      tags: tTags,
      subtasksTotal: tSubs.length,
      subtasksDone: tSubs.filter((s) => s.isCompleted).length,
      commentsCount: tCommentsCount,
      dependsOnTaskIds: Array.from(dependsOnMap.get(t.id) ?? []),
      dependentTaskIds: Array.from(dependentsIdMap.get(t.id) ?? []),
    };
  });
}
