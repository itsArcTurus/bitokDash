import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { bits, subtasks, tasks, taskTags } from "@/db/schema";
import {
  ensureActiveTermOrThrow,
  getAuthedContextWithPerms,
  jsonErr,
  jsonOk,
} from "@/lib/api-helpers";
import { createNotification, logAudit } from "@/lib/audit";

const BatchTaskItemSchema = z.object({
  tempId: z.string().min(1),
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(2000).optional().default(""),
  priority: z.enum(["low", "normal", "high"]).default("normal"),
  assigneeId: z.string().nullable().optional().default(null),
  deadline: z.string().nullable().optional().default(null),
  dependsOnTempId: z.string().nullable().optional().default(null),
  subtasks: z.array(z.string().trim().min(1)).optional().default([]),
});

const BatchCreateSchema = z.object({
  bitId: z.string().min(1),
  termId: z.string().optional(),
  tagIds: z.array(z.string()).optional().default([]),
  tasks: z.array(BatchTaskItemSchema).min(1).max(20),
});

export async function POST(req: Request) {
  const ctx = await getAuthedContextWithPerms();
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);

  const body = await req.json();
  const parsed = BatchCreateSchema.safeParse(body);
  if (!parsed.success) return jsonErr("لیست تسک‌های ارسالی معتبر نیست.", 400);

  if (!ctx.permissions.canCreateTaskInBit(parsed.data.bitId)) {
    return jsonErr("شما مجوز ساخت تسک در این بیت را ندارید.", 403);
  }

  const targetTermId = parsed.data.termId || ctx.activeTerm?.id;
  if (!targetTermId) return jsonErr("دوره فعالی یافت نشد.", 400);

  const termGuard = await ensureActiveTermOrThrow(targetTermId, ctx.association.id);
  if (!termGuard.ok) return jsonErr(termGuard.error, termGuard.status);

  const [bit] = await db
    .select()
    .from(bits)
    .where(and(eq(bits.id, parsed.data.bitId), eq(bits.associationId, ctx.association.id)));
  if (!bit) return jsonErr("بیت انتخاب‌شده معتبر نیست.", 404);

  const now = new Date().toISOString();
  const tempToRealId = new Map<string, string>();
  for (const item of parsed.data.tasks) {
    tempToRealId.set(item.tempId, crypto.randomUUID());
  }

  // Insert sequentially respecting topological order (no blocker FK issues)
  for (let i = 0; i < parsed.data.tasks.length; i++) {
    const item = parsed.data.tasks[i];
    const realId = tempToRealId.get(item.tempId)!;
    const blockerId = item.dependsOnTempId
      ? tempToRealId.get(item.dependsOnTempId) ?? null
      : null;

    await db.insert(tasks).values({
      id: realId,
      associationId: ctx.association.id,
      termId: targetTermId,
      bitId: parsed.data.bitId,
      title: item.title,
      description: item.description,
      status: blockerId ? "blocked" : "in_progress",
      priority: item.priority,
      assigneeId: item.assigneeId || null,
      creatorId: ctx.user.id,
      deadline: item.deadline || null,
      blockedByTaskId: blockerId,
      blockCategory: blockerId ? "task_dependency" : null,
      blockReason: blockerId ? "وابسته به تکمیل تسک پیش‌نیاز در برنامه اجرایی." : null,
      position: i,
      createdAt: now,
      updatedAt: now,
    });

    if (parsed.data.tagIds.length > 0) {
      await db.insert(taskTags).values(
        parsed.data.tagIds.map((tagId) => ({ taskId: realId, tagId }))
      );
    }

    if (item.subtasks.length > 0) {
      await db.insert(subtasks).values(
        item.subtasks.map((st, idx) => ({
          id: crypto.randomUUID(),
          taskId: realId,
          title: st,
          isCompleted: false,
          position: idx,
          createdAt: now,
        }))
      );
    }

    if (item.assigneeId && item.assigneeId !== ctx.user.id) {
      await createNotification({
        associationId: ctx.association.id,
        userId: item.assigneeId,
        type: "assigned",
        taskId: realId,
        title: `تسک جدید در ${bit.name}`,
        body: `تسک «${item.title}» به شما سپرده شد.`,
      });
    }
  }

  await logAudit({
    associationId: ctx.association.id,
    actorId: ctx.user.id,
    entityType: "task",
    entityId: parsed.data.bitId,
    action: "task.batch_created_from_goal",
    metadata: { count: parsed.data.tasks.length, bitName: bit.name },
  });

  return jsonOk({ createdCount: parsed.data.tasks.length }, 201);
}
