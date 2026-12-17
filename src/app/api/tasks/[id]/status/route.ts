import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { bitMemberships, associationMemberships, comments, tasks, taskTags } from "@/db/schema";
import {
  ensureActiveTermOrThrow,
  getAuthedContextWithPerms,
  jsonErr,
  jsonOk,
} from "@/lib/api-helpers";
import { createNotification, logAudit } from "@/lib/audit";
import {
  validateStatusTransition,
  wouldCreateDependencyCycle,
} from "@/lib/task-rules";

const StatusTransitionSchema = z.object({
  status: z.enum([
    "in_progress",
    "pause_requested",
    "blocked",
    "completed",
    "cancelled",
  ]),
  blockedByTaskId: z.string().nullable().optional(),
  blockCategory: z.string().nullable().optional(),
  blockReason: z.string().nullable().optional(),
  pauseCategory: z.string().nullable().optional(),
  pauseReason: z.string().nullable().optional(),
  cancelCategory: z.string().nullable().optional(),
  cancelReason: z.string().nullable().optional(),
  position: z.number().int().optional(),
  resolution: z
    .enum([
      "approve_reassign",
      "approve_block",
      "approve_cancel",
      "reject_resume",
    ])
    .optional(),
  newAssigneeId: z.string().nullable().optional(),
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const ctx = await getAuthedContextWithPerms();
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);

  const { id } = await params;
  const [existing] = await db
    .select()
    .from(tasks)
    .where(
      and(
        eq(tasks.id, id),
        eq(tasks.associationId, ctx.association.id),
        isNull(tasks.deletedAt)
      )
    );
  if (!existing) return jsonErr("تسک یافت نشد.", 404);

  const termGuard = await ensureActiveTermOrThrow(
    existing.termId,
    ctx.association.id
  );
  if (!termGuard.ok) return jsonErr(termGuard.error, termGuard.status);

  const body = await req.json();
  const parsed = StatusTransitionSchema.safeParse(body);
  if (!parsed.success) return jsonErr("وضعیت یا پارامترها نامعتبر است.", 400);

  const data = parsed.data;
  const now = new Date().toISOString();

  const existingTags = await db
    .select({ id: taskTags.tagId })
    .from(taskTags)
    .where(eq(taskTags.taskId, id));

  // Check permissions
  if (data.resolution) {
    if (!ctx.permissions.canResolvePauseRequest(existing.bitId)) {
      return jsonErr(
        "فقط کوردینیتور بیت یا دبیر انجمن می‌تواند درخواست وقفه را بررسی کند.",
        403
      );
    }
  } else if (data.status === "cancelled") {
    if (!ctx.permissions.canCancelTask(existing.bitId)) {
      return jsonErr(
        "فقط کوردینیتور بیت یا دبیر انجمن می‌تواند تسک را لغو کند.",
        403
      );
    }
  } else if (
    !ctx.permissions.canCompleteOrRequestPauseTask(
      { ...existing, tags: existingTags },
      ctx.user.id
    )
  ) {
    return jsonErr("شما مجوز تغییر وضعیت این تسک را ندارید.", 403);
  }

  // Validate transition rules
  const validation = validateStatusTransition({
    status: data.status,
    blockedByTaskId: data.blockedByTaskId,
    blockCategory: data.blockCategory,
    blockReason: data.blockReason,
    pauseCategory: data.pauseCategory,
    pauseReason: data.pauseReason,
    cancelCategory: data.cancelCategory,
    cancelReason: data.cancelReason,
  });
  if (!validation.ok) return jsonErr(validation.error, 400);

  // Check dependency cycle when setting blockedByTaskId
  if (data.status === "blocked" && data.blockedByTaskId) {
    const assocTasks = await db
      .select({ id: tasks.id, blockedByTaskId: tasks.blockedByTaskId })
      .from(tasks)
      .where(
        and(eq(tasks.associationId, ctx.association.id), isNull(tasks.deletedAt))
      );

    if (!assocTasks.some((t) => t.id === data.blockedByTaskId)) {
      return jsonErr("تسک مسدودکننده در این انجمن یافت نشد.", 404);
    }

    const edges = new Map(assocTasks.map((t) => [t.id, t.blockedByTaskId]));
    if (wouldCreateDependencyCycle(id, data.blockedByTaskId, edges)) {
      return jsonErr("دور در وابستگی تسک‌ها مجاز نیست.", 400);
    }
  }

  const updateSet: Partial<typeof tasks.$inferInsert> = {
    status: data.status,
    updatedAt: now,
    completedAt: data.status === "completed" ? now : null,
  };

  if (data.position !== undefined) updateSet.position = data.position;

  if (data.status === "blocked") {
    updateSet.blockedByTaskId = data.blockedByTaskId || null;
    updateSet.blockCategory =
      data.blockCategory ||
      (data.blockedByTaskId ? "task_dependency" : "other");
    updateSet.blockReason = data.blockReason?.trim() || null;
  } else if (data.status === "in_progress") {
    updateSet.blockedByTaskId = null;
    updateSet.blockCategory = null;
    updateSet.blockReason = null;
  }

  if (data.status === "pause_requested") {
    updateSet.pauseCategory = data.pauseCategory || "other";
    updateSet.pauseReason = data.pauseReason?.trim() || null;
  }

  if (data.status === "cancelled") {
    updateSet.cancelCategory = data.cancelCategory || "other";
    updateSet.cancelReason = data.cancelReason?.trim() || null;
  }

  if (data.resolution === "approve_reassign") {
    updateSet.assigneeId = data.newAssigneeId ?? null;
  }

  await db.update(tasks).set(updateSet).where(eq(tasks.id, id));

  // Side effects: comments & notifications
  if (data.status === "pause_requested" && data.pauseReason) {
    await db.insert(comments).values({
      id: crypto.randomUUID(),
      taskId: id,
      authorId: ctx.user.id,
      content: data.pauseReason.trim(),
      kind: "pause_request",
      createdAt: now,
    });

    const coords = await db
      .select({ userId: bitMemberships.userId })
      .from(bitMemberships)
      .where(
        and(
          eq(bitMemberships.bitId, existing.bitId),
          eq(bitMemberships.role, "coordinator")
        )
      );
    const secs = await db
      .select({ userId: associationMemberships.userId })
      .from(associationMemberships)
      .where(
        and(
          eq(associationMemberships.associationId, ctx.association.id),
          eq(associationMemberships.role, "secretary")
        )
      );
    const recipients = new Set([
      ...coords.map((c) => c.userId),
      ...secs.map((s) => s.userId),
    ]);
    recipients.delete(ctx.user.id);

    for (const uid of recipients) {
      await createNotification({
        associationId: ctx.association.id,
        userId: uid,
        type: "pause_requested",
        taskId: id,
        title: "درخواست وقفه / انصراف جدید",
        body: `${ctx.user.fullName} برای «${existing.title}» درخواست وقفه ثبت کرد.`,
      });
    }
  }

  if (data.status === "blocked") {
    const note =
      data.blockReason?.trim() || "به دلیل وابستگی به تسک دیگر متوقف شد.";
    await db.insert(comments).values({
      id: crypto.randomUUID(),
      taskId: id,
      authorId: ctx.user.id,
      content: note,
      kind: "blocker",
      createdAt: now,
    });
  }

  if (data.status === "cancelled" && data.cancelReason) {
    await db.insert(comments).values({
      id: crypto.randomUUID(),
      taskId: id,
      authorId: ctx.user.id,
      content: data.cancelReason.trim(),
      kind: "cancel",
      createdAt: now,
    });
  }

  if (data.resolution && existing.assigneeId && existing.assigneeId !== ctx.user.id) {
    await createNotification({
      associationId: ctx.association.id,
      userId: existing.assigneeId,
      type: "request_resolved",
      taskId: id,
      title: "نتیجه بررسی درخواست وقفه",
      body: `درخواست شما برای «${existing.title}» توسط ${ctx.user.fullName} بررسی و تعیین‌تکلیف شد.`,
    });
  }

  // Unblock notification when blocking task finishes or cancels
  if (data.status === "completed" || data.status === "cancelled") {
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
          title:
            data.status === "completed"
              ? "مانع تسک برطرف شد"
              : "تسک پیش‌نیاز لغو شد",
          body:
            data.status === "completed"
              ? `تسک پیش‌نیاز «${existing.title}» تکمیل شد؛ می‌توانید «${w.title}» را ادامه دهید.`
              : `تسک پیش‌نیاز «${existing.title}» لغو شد؛ وضعیت «${w.title}» را بررسی کنید.`,
        });
      }
    }
  }

  await logAudit({
    associationId: ctx.association.id,
    actorId: ctx.user.id,
    entityType: "task",
    entityId: id,
    action: `task.${data.status}`,
    metadata: {
      title: existing.title,
      from: existing.status,
      to: data.status,
      resolution: data.resolution ?? null,
    },
  });

  return jsonOk({ ok: true });
}
