import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { subtasks, tasks } from "@/db/schema";
import {
  ensureActiveTermOrThrow,
  getAuthedContextWithPerms,
  jsonErr,
  jsonOk,
} from "@/lib/api-helpers";

const AddSubtaskSchema = z.object({
  title: z.string().trim().min(1).max(160),
});

const PatchSubtaskSchema = z.object({
  subtaskId: z.string().min(1),
  isCompleted: z.boolean(),
});

const DeleteSubtaskSchema = z.object({
  subtaskId: z.string().min(1),
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const ctx = await getAuthedContextWithPerms();
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);

  const { id: taskId } = await params;
  const [task] = await db
    .select()
    .from(tasks)
    .where(and(eq(tasks.id, taskId), eq(tasks.associationId, ctx.association.id), isNull(tasks.deletedAt)));
  if (!task) return jsonErr("تسک یافت نشد.", 404);

  const termGuard = await ensureActiveTermOrThrow(task.termId, ctx.association.id);
  if (!termGuard.ok) return jsonErr(termGuard.error, termGuard.status);

  if (!ctx.permissions.canCompleteOrRequestPauseTask(task, ctx.user.id)) {
    return jsonErr("عدم دسترسی به افزودن زیرتسک.", 403);
  }

  const body = await req.json();
  const parsed = AddSubtaskSchema.safeParse(body);
  if (!parsed.success) return jsonErr("عنوان زیرتسک الزامی است.", 400);

  const subtask = {
    id: crypto.randomUUID(),
    taskId,
    title: parsed.data.title,
    isCompleted: false,
    position: 0,
    createdAt: new Date().toISOString(),
  };
  await db.insert(subtasks).values(subtask);
  return jsonOk({ subtask }, 201);
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const ctx = await getAuthedContextWithPerms();
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);

  const { id: taskId } = await params;
  const [task] = await db
    .select()
    .from(tasks)
    .where(and(eq(tasks.id, taskId), eq(tasks.associationId, ctx.association.id), isNull(tasks.deletedAt)));
  if (!task) return jsonErr("تسک یافت نشد.", 404);

  const termGuard = await ensureActiveTermOrThrow(task.termId, ctx.association.id);
  if (!termGuard.ok) return jsonErr(termGuard.error, termGuard.status);

  if (!ctx.permissions.canCompleteOrRequestPauseTask(task, ctx.user.id)) {
    return jsonErr("عدم دسترسی به ویرایش زیرتسک.", 403);
  }

  const body = await req.json();
  const parsed = PatchSubtaskSchema.safeParse(body);
  if (!parsed.success) return jsonErr("پارامتر نامعتبر.", 400);

  await db
    .update(subtasks)
    .set({ isCompleted: parsed.data.isCompleted })
    .where(and(eq(subtasks.id, parsed.data.subtaskId), eq(subtasks.taskId, taskId)));

  return jsonOk({ ok: true });
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const ctx = await getAuthedContextWithPerms();
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);

  const { id: taskId } = await params;
  const [task] = await db
    .select()
    .from(tasks)
    .where(and(eq(tasks.id, taskId), eq(tasks.associationId, ctx.association.id), isNull(tasks.deletedAt)));
  if (!task) return jsonErr("تسک یافت نشد.", 404);

  if (!ctx.permissions.canCompleteOrRequestPauseTask(task, ctx.user.id)) {
    return jsonErr("عدم دسترسی.", 403);
  }

  const body = await req.json();
  const parsed = DeleteSubtaskSchema.safeParse(body);
  if (!parsed.success) return jsonErr("پارامتر نامعتبر.", 400);

  await db
    .delete(subtasks)
    .where(and(eq(subtasks.id, parsed.data.subtaskId), eq(subtasks.taskId, taskId)));

  return jsonOk({ ok: true });
}
