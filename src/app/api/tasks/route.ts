import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { bits, taskDependencies, tasks, taskTags } from "@/db/schema";
import {
  ensureActiveTermOrThrow,
  getAuthedContextWithPerms,
  jsonErr,
  jsonOk,
} from "@/lib/api-helpers";
import { createNotification, logAudit } from "@/lib/audit";
import { getHydratedTasks } from "@/lib/task-queries";

const CreateTaskSchema = z.object({
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(2000).optional().default(""),
  bitId: z.string().min(1),
  termId: z.string().optional(),
  priority: z.enum(["low", "normal", "high"]).optional().default("normal"),
  assigneeId: z.string().nullable().optional().default(null),
  deadline: z.string().nullable().optional().default(null),
  tagIds: z.array(z.string()).optional().default([]),
  dependsOnTaskIds: z.array(z.string()).optional().default([]),
});

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const ctx = await getAuthedContextWithPerms(searchParams.get("termId"));
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);

  const onlyDeleted = searchParams.get("deleted") === "true";
  let list = await getHydratedTasks({
    associationId: ctx.association.id,
    termId: ctx.activeTerm?.id,
    onlyDeleted,
  });

  if (onlyDeleted) {
    // Only Secretary or Bit Coordinator of the deleted task's bit can see Trash
    list = list.filter((t) => ctx.permissions.canRestoreTask(t.bitId));
  } else {
    // Enforce role-based task visibility
    list = list.filter((t) => ctx.permissions.canViewTask(t, ctx.user.id));
  }

  const bitId = searchParams.get("bitId");
  const status = searchParams.get("status");
  const tagId = searchParams.get("tagId");
  const q = searchParams.get("q")?.trim().toLowerCase();
  const mine = searchParams.get("mine") === "true";
  const unassigned = searchParams.get("unassigned") === "true";
  const overdue = searchParams.get("overdue") === "true";

  if (bitId) list = list.filter((t) => t.bitId === bitId);
  if (status) list = list.filter((t) => t.status === status);
  if (tagId) list = list.filter((t) => t.tags.some((tg) => tg.id === tagId));
  if (mine) list = list.filter((t) => t.assigneeId === ctx.user.id);
  if (unassigned) list = list.filter((t) => !t.assigneeId);
  if (overdue) list = list.filter((t) => t.relativeDeadline.isOverdue);
  if (q) {
    list = list.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        (t.assigneeName ?? "").toLowerCase().includes(q) ||
        t.bitName.toLowerCase().includes(q)
    );
  }

  return jsonOk({ tasks: list });
}

export async function POST(req: Request) {
  const ctx = await getAuthedContextWithPerms();
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);

  const body = await req.json();
  const parsed = CreateTaskSchema.safeParse(body);
  if (!parsed.success) return jsonErr("عنوان و بیت تسک معتبر نیست.", 400);

  if (!ctx.permissions.canCreateTaskInTag(parsed.data.bitId, parsed.data.tagIds)) {
    return jsonErr("شما مجوز ساخت تسک در این بیت یا زیربخش را ندارید.", 403);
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
  const taskId = crypto.randomUUID();

  await db.insert(tasks).values({
    id: taskId,
    associationId: ctx.association.id,
    termId: targetTermId,
    bitId: parsed.data.bitId,
    title: parsed.data.title,
    description: parsed.data.description,
    status: "in_progress",
    priority: parsed.data.priority,
    assigneeId: parsed.data.assigneeId || null,
    creatorId: ctx.user.id,
    deadline: parsed.data.deadline || null,
    position: 0,
    createdAt: now,
    updatedAt: now,
  });

  if (parsed.data.tagIds.length > 0) {
    await db.insert(taskTags).values(
      parsed.data.tagIds.map((tagId) => ({ taskId, tagId }))
    );
  }

  const uniqueDepIds = Array.from(new Set(parsed.data.dependsOnTaskIds.filter(Boolean)));
  if (uniqueDepIds.length > 0) {
    await db.insert(taskDependencies).values(
      uniqueDepIds.map((dependsOnTaskId) => ({
        taskId,
        dependsOnTaskId,
        createdAt: now,
      }))
    );
  }

  if (parsed.data.assigneeId && parsed.data.assigneeId !== ctx.user.id) {
    await createNotification({
      associationId: ctx.association.id,
      userId: parsed.data.assigneeId,
      type: "assigned",
      taskId,
      title: `تسک جدید در ${bit.name}`,
      body: `تسک «${parsed.data.title}» به شما واگذار شد.`,
    });
  }

  await logAudit({
    associationId: ctx.association.id,
    actorId: ctx.user.id,
    entityType: "task",
    entityId: taskId,
    action: "task.created",
    metadata: { title: parsed.data.title, bitName: bit.name },
  });

  const hydrated = await getHydratedTasks({
    associationId: ctx.association.id,
    termId: targetTermId,
  });
  const created = hydrated.find((t) => t.id === taskId);

  return jsonOk({ task: created }, 201);
}
