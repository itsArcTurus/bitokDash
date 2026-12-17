import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { comments, subtasks, taskDependencies, tasks, taskTags, users } from "@/db/schema";
import {
  ensureActiveTermOrThrow,
  getAuthedContextWithPerms,
  jsonErr,
  jsonOk,
} from "@/lib/api-helpers";
import { createNotification, logAudit } from "@/lib/audit";
import { type CriticalPathEdgeInput, wouldCreateCycle } from "@/lib/critical-path";
import { getHydratedTasks } from "@/lib/task-queries";

const PatchTaskSchema = z.object({
  title: z.string().trim().min(2).max(160).optional(),
  description: z.string().trim().max(2000).optional(),
  priority: z.enum(["low", "normal", "high"]).optional(),
  assigneeId: z.string().nullable().optional(),
  deadline: z.string().nullable().optional(),
  bitId: z.string().optional(),
  position: z.number().int().optional(),
  tagIds: z.array(z.string()).optional(),
  dependsOnTaskIds: z.array(z.string()).optional(),
});

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const ctx = await getAuthedContextWithPerms();
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);

  const { id } = await params;
  const all = await getHydratedTasks({
    associationId: ctx.association.id,
    includeDeleted: true,
  });
  const task = all.find((t) => t.id === id);
  if (!task) return jsonErr("تسک یافت نشد.", 404);
  if (!ctx.permissions.canViewTask(task, ctx.user.id)) {
    return jsonErr("شما مجوز مشاهده این تسک را ندارید.", 403);
  }

  const taskSubtasks = await db
    .select()
    .from(subtasks)
    .where(eq(subtasks.taskId, id))
    .orderBy(asc(subtasks.position), asc(subtasks.createdAt));

  const taskComments = await db
    .select({
      id: comments.id,
      content: comments.content,
      kind: comments.kind,
      createdAt: comments.createdAt,
      authorId: comments.authorId,
      authorName: users.fullName,
      authorAvatarColor: users.avatarColor,
    })
    .from(comments)
    .innerJoin(users, eq(users.id, comments.authorId))
    .where(eq(comments.taskId, id))
    .orderBy(asc(comments.createdAt));

  const taskMap = new Map(all.map((t) => [t.id, t]));

  const prerequisites = task.dependsOnTaskIds
    .map((depId) => taskMap.get(depId))
    .filter((t): t is NonNullable<typeof t> => Boolean(t && !t.deletedAt))
    .map((t) => ({
      id: t.id,
      title: t.title,
      status: t.status,
      bitName: t.bitName,
      assigneeName: t.assigneeName,
    }));

  const dependents = all
    .filter((t) => t.dependsOnTaskIds.includes(id) && !t.deletedAt)
    .map((t) => ({
      id: t.id,
      title: t.title,
      status: t.status,
      bitName: t.bitName,
      assigneeName: t.assigneeName,
    }));

  return jsonOk({
    task,
    subtasks: taskSubtasks,
    comments: taskComments,
    prerequisites,
    dependents,
  });
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const ctx = await getAuthedContextWithPerms();
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);

  const { id } = await params;
  const [existing] = await db
    .select()
    .from(tasks)
    .where(and(eq(tasks.id, id), eq(tasks.associationId, ctx.association.id), isNull(tasks.deletedAt)));
  if (!existing) return jsonErr("تسک یافت نشد.", 404);

  const termGuard = await ensureActiveTermOrThrow(existing.termId, ctx.association.id);
  if (!termGuard.ok) return jsonErr(termGuard.error, termGuard.status);

  const body = await req.json();
  const parsed = PatchTaskSchema.safeParse(body);
  if (!parsed.success) return jsonErr("ورودی ویرایش معتبر نیست.", 400);

  const existingTaskTags = await db
    .select({ id: taskTags.tagId })
    .from(taskTags)
    .where(eq(taskTags.taskId, id));

  if (!ctx.permissions.canEditTask({ ...existing, tags: existingTaskTags }, ctx.user.id)) {
    return jsonErr("فقط دبیر، کوردینیتور بیت یا منتور تیم مربوطه مجاز به ویرایش یا واگذاری این تسک است.", 403);
  }

  const now = new Date().toISOString();
  const { tagIds, dependsOnTaskIds, ...fields } = parsed.data;

  let uniqueDepIds: string[] | undefined;
  if (dependsOnTaskIds !== undefined) {
    uniqueDepIds = Array.from(new Set(dependsOnTaskIds.filter(Boolean)));
    if (uniqueDepIds.includes(id)) {
      return jsonErr("تسک نمی‌تواند پیش‌نیاز خودش باشد.", 400);
    }

    const assocTasks = await db
      .select({
        id: tasks.id,
        blockedByTaskId: tasks.blockedByTaskId,
      })
      .from(tasks)
      .where(
        and(
          eq(tasks.associationId, ctx.association.id),
          isNull(tasks.deletedAt)
        )
      );

    const assocTaskSet = new Set(assocTasks.map((t) => t.id));
    for (const depId of uniqueDepIds) {
      if (!assocTaskSet.has(depId)) {
        return jsonErr("تسک پیش‌نیاز انتخاب‌شده در این انجمن یافت نشد.", 400);
      }
    }

    const assocTaskIds = assocTasks.map((t) => t.id);
    const existingDeps =
      assocTaskIds.length > 0
        ? await db
            .select({
              taskId: taskDependencies.taskId,
              dependsOnTaskId: taskDependencies.dependsOnTaskId,
            })
            .from(taskDependencies)
            .where(inArray(taskDependencies.taskId, assocTaskIds))
        : [];

    const simulatedEdges: CriticalPathEdgeInput[] = existingDeps
      .filter((d) => d.taskId !== id)
      .map((d) => ({ fromTaskId: d.dependsOnTaskId, toTaskId: d.taskId }));

    for (const t of assocTasks) {
      if (t.blockedByTaskId && t.id !== id) {
        simulatedEdges.push({ fromTaskId: t.blockedByTaskId, toTaskId: t.id });
      }
    }

    for (const depId of uniqueDepIds) {
      if (wouldCreateCycle(simulatedEdges, depId, id)) {
        return jsonErr("افزودن این پیش‌نیاز باعث ایجاد چرخه وابستگی می‌شود.", 400);
      }
      simulatedEdges.push({ fromTaskId: depId, toTaskId: id });
    }
  }

  await db
    .update(tasks)
    .set({ ...fields, updatedAt: now })
    .where(eq(tasks.id, id));

  if (tagIds !== undefined) {
    await db.delete(taskTags).where(eq(taskTags.taskId, id));
    if (tagIds.length > 0) {
      await db.insert(taskTags).values(tagIds.map((tagId) => ({ taskId: id, tagId })));
    }
  }

  if (uniqueDepIds !== undefined) {
    await db.delete(taskDependencies).where(eq(taskDependencies.taskId, id));
    if (uniqueDepIds.length > 0) {
      await db.insert(taskDependencies).values(
        uniqueDepIds.map((dependsOnTaskId) => ({
          taskId: id,
          dependsOnTaskId,
          createdAt: now,
        }))
      );
    }
  }

  if (
    parsed.data.assigneeId &&
    parsed.data.assigneeId !== existing.assigneeId &&
    parsed.data.assigneeId !== ctx.user.id
  ) {
    await createNotification({
      associationId: ctx.association.id,
      userId: parsed.data.assigneeId,
      type: "assigned",
      taskId: id,
      title: "تسک جدید به شما واگذار شد",
      body: `تسک «${parsed.data.title ?? existing.title}» به شما سپرده شد.`,
    });
  }

  if (parsed.data.assigneeId !== undefined && parsed.data.assigneeId !== existing.assigneeId) {
    await logAudit({
      associationId: ctx.association.id,
      actorId: ctx.user.id,
      entityType: "task",
      entityId: id,
      action: "task.assignee_changed",
      metadata: { title: existing.title, assigneeId: parsed.data.assigneeId },
    });
  }

  return jsonOk({ ok: true });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const ctx = await getAuthedContextWithPerms();
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);

  const { id } = await params;
  const [existing] = await db
    .select()
    .from(tasks)
    .where(and(eq(tasks.id, id), eq(tasks.associationId, ctx.association.id), isNull(tasks.deletedAt)));
  if (!existing) return jsonErr("تسک یافت نشد.", 404);

  if (!ctx.permissions.canRestoreTask(existing.bitId)) {
    return jsonErr("فقط دبیر یا کوردینیتور بیت می‌تواند تسک را حذف کند.", 403);
  }

  const now = new Date().toISOString();
  await db
    .update(tasks)
    .set({ deletedAt: now, deletedById: ctx.user.id, updatedAt: now })
    .where(eq(tasks.id, id));

  // Notify assignees of tasks blocked by this deleted task
  const waiting = await db
    .select()
    .from(tasks)
    .where(
      and(
        eq(tasks.associationId, ctx.association.id),
        eq(tasks.blockedByTaskId, id),
        isNull(tasks.deletedAt)
      )
    );
  for (const w of waiting) {
    if (w.assigneeId) {
      await createNotification({
        associationId: ctx.association.id,
        userId: w.assigneeId,
        type: "unblocked",
        taskId: w.id,
        title: "تسک مسدودکننده حذف شد",
        body: `تسک پیش‌نیاز «${existing.title}» به حذف‌شده‌ها منتقل شد؛ وضعیت تسک «${w.title}» را بررسی کنید.`,
      });
    }
  }

  await logAudit({
    associationId: ctx.association.id,
    actorId: ctx.user.id,
    entityType: "task",
    entityId: id,
    action: "task.soft_deleted",
    metadata: { title: existing.title },
  });

  return jsonOk({ ok: true });
}