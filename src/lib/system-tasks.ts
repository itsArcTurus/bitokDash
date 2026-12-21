import { assertWritableCircle, closePending } from "./period";
import { AsyncLocalStorage } from "node:async_hooks";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { systemDb } from "@/db/system-db";
import {
  circleMemberships,
  circleRoles,
  circles,
  eventTasks,
  roleMembers, prerequisites,
  systemAudit,
  systemUsers,
  taskAssignments,
  taskRequests,
} from "@/db/system-schema";
import { assertTaskStatus } from "./system-rules";
import {
  findNearestTaskReviewer,
  getCirclePermissions,
  getVisibleCirclesForUser,
} from "./system-permissions";
import { recordNotification } from "./system-notifications";

const timestamp = () => new Date().toISOString();

type TaskTx = Parameters<Parameters<typeof systemDb.transaction>[0]>[0];
// A confirmed proposal may call several task services. Keep reads and writes
// on the same connection without sharing the transaction across requests.
const batch = new AsyncLocalStorage<TaskTx>();
const taskDb = () => batch.getStore() ?? systemDb;
export function taskTransaction<T>(work: (tx: TaskTx) => Promise<T>): Promise<T> {
  const active = batch.getStore();
  return active ? work(active) : systemDb.transaction(tx => batch.run(tx, () => work(tx)));
}

export async function moveTasksToRole(input: { actorId: string; eventId: string; taskIds: string[]; roleId: string | null; beforeId?: string | null }) {
  if (!input.taskIds.length || new Set(input.taskIds).size !== input.taskIds.length) throw Error("تسک‌های انتخابی معتبر نیستند.");
  await assertEventCircle(input.eventId);
  const permissions = await getCirclePermissions(input.actorId, input.eventId);
  if (!permissions?.canManageCircle) throw Error("فقط مسئول رویداد یا مدیر بالادستی می‌تواند تسک‌ها را جابه‌جا کند.");
  return taskTransaction(async (tx) => {
    const [role] = input.roleId ? await tx.select({ id: circleRoles.id }).from(circleRoles)
      .where(and(eq(circleRoles.id, input.roleId), eq(circleRoles.circleId, input.eventId))) : [];
    if (input.roleId && !role) throw Error("تیم مقصد متعلق به این رویداد نیست.");
    const tasks = await tx.select().from(eventTasks).where(inArray(eventTasks.id, input.taskIds));
    if (tasks.length !== input.taskIds.length || tasks.some((task) => task.eventId !== input.eventId || task.deletedAt))
      throw Error("همهٔ تسک‌ها باید متعلق به همین رویداد باشند.");
    const assigneeIds = [...new Set(tasks.map((task) => task.assigneeId).filter((id): id is string => Boolean(id)))];
    if (input.roleId && assigneeIds.length && tasks.some(task => task.roleId !== input.roleId)) {
      const members = await tx.select({ userId: roleMembers.userId }).from(roleMembers)
        .where(and(eq(roleMembers.roleId, input.roleId), isNull(roleMembers.leftAt), inArray(roleMembers.userId, assigneeIds)));
      if (members.length !== assigneeIds.length) throw Error("ابتدا مسئولان فعلی را به تیم مقصد اضافه کنید یا تسک‌ها را بدون مسئول کنید.");
    }
    const now = timestamp();
    await tx.update(eventTasks).set({ roleId: input.roleId, updatedAt: now }).where(inArray(eventTasks.id, input.taskIds));
    if (input.beforeId !== undefined) {
      const siblings = await tx.select({ id: eventTasks.id }).from(eventTasks)
        .where(and(eq(eventTasks.eventId, input.eventId), input.roleId ? eq(eventTasks.roleId, input.roleId) : isNull(eventTasks.roleId), isNull(eventTasks.deletedAt)))
        .orderBy(sql`coalesce(${eventTasks.position}, 2147483647)`, desc(eventTasks.updatedAt), eventTasks.id);
      const ordered = siblings.map(task => task.id).filter(id => !input.taskIds.includes(id));
      const index = input.beforeId === null ? ordered.length : ordered.indexOf(input.beforeId);
      if (index < 0) throw Error("موقعیت مقصد معتبر نیست.");
      ordered.splice(index, 0, ...input.taskIds);
      for (const [position, id] of ordered.entries()) await tx.update(eventTasks).set({ position }).where(eq(eventTasks.id, id));
    }
    await tx.insert(systemAudit).values(tasks.map((task) => ({ id: crypto.randomUUID(), circleId: input.eventId,
      actorId: input.actorId, entityType: "task", entityId: task.id, action: "task.role_changed",
      beforeJson: JSON.stringify({ roleId: task.roleId }), afterJson: JSON.stringify({ roleId: input.roleId }), createdAt: now })));
  });
}

async function assertEventCircle(eventId: string) {
  const [eventCircle] = await taskDb()
    .select()
    .from(circles)
    .where(eq(circles.id, eventId));
  if (!eventCircle) throw new Error("ایونت یافت نشد.");
  if (eventCircle.kind !== "event" && eventCircle.kind !== "workgroup") {
    throw new Error("تسک فقط باید درون یک ایونت یا زیرحلقهٔ کاری تعریف شود.");
  }
  if(eventCircle.status!=="active") throw Error("ایونت بسته است.");
  await assertWritableCircle(eventId, false, taskDb());
  return eventCircle;
}

async function assertActiveEventMember(userId: string, eventId: string) {
  const [user] = await taskDb()
    .select({ id: systemUsers.id, fullName: systemUsers.fullName })
    .from(systemUsers)
    .where(and(eq(systemUsers.id, userId), eq(systemUsers.isActive, true)));
  if (!user) throw new Error("کاربر فعال یافت نشد.");

  const [membership] = await taskDb()
    .select({ id: circleMemberships.id })
    .from(circleMemberships)
    .where(
      and(
        eq(circleMemberships.circleId, eventId),
        eq(circleMemberships.userId, userId),
        isNull(circleMemberships.leftAt)
      )
    );
  const [eventCircle] = await taskDb()
    .select({ ownerId: circles.ownerId })
    .from(circles)
    .where(eq(circles.id, eventId));

  if (!membership && eventCircle?.ownerId !== userId) {
    throw new Error("مسئول تسک باید عضو فعال همان Circle باشد.");
  }
  return user;
}

export async function createEventTask(input: {
  actorId: string;
  eventId: string;
  prereqId?: string;
  parentTaskId?: string | null;
  roleId?: string | null;
  title: string;
  description?: string;
  assigneeId?: string | null;
  dueAt?: string | null;
}) {
  const title = input.title.trim();
  if (!title) throw new Error("عنوان تسک الزامی است.");

  const eventCircle = await assertEventCircle(input.eventId);
  if (eventCircle.status !== "active") {
    throw new Error("در ایونت غیرفعال نمی‌توان تسک جدید ایجاد کرد.");
  }

  const perms = await getCirclePermissions(input.actorId, eventCircle.id);
  if (!perms) throw new Error("دسترسی نامعتبر.");

  const allowedByRole =
    Boolean(input.roleId) && perms.canManageRole(input.roleId!);
  if (!perms.canManageCircle && !allowedByRole) {
    throw new Error("مجوز ایجاد تسک در این ایونت را ندارید.");
  }

  if (input.parentTaskId) {
    const [parentTask] = await taskDb()
      .select({ id: eventTasks.id, eventId: eventTasks.eventId,deletedAt:eventTasks.deletedAt,roleId:eventTasks.roleId })
      .from(eventTasks)
      .where(eq(eventTasks.id, input.parentTaskId));
    if (!parentTask || parentTask.deletedAt || (!perms.canManageCircle && parentTask.roleId!==input.roleId) || parentTask.eventId !== eventCircle.id) {
      throw new Error("تسک والد متعلق به این ایونت نیست.");
    }
  }

  if (input.roleId) {
    const [role] = await taskDb()
      .select({ id: circleRoles.id, circleId: circleRoles.circleId })
      .from(circleRoles)
      .where(eq(circleRoles.id, input.roleId));
    if (!role || role.circleId !== eventCircle.id) {
      throw new Error("نقش کاری متعلق به این ایونت نیست.");
    }
  }

  const assigneeId = input.assigneeId ?? null;
  if (assigneeId) {
    await assertActiveEventMember(assigneeId, eventCircle.id);
    if (!perms.canManageCircle && input.roleId &&
      !(await replacementMembers({eventId: input.eventId, roleId: input.roleId, assigneeId:null})).some(m => m.id === assigneeId))
      throw Error("مسئول باید عضو نقش تحت مدیریت شما باشد.");
  }

  const status = assigneeId ? "in_progress" : "unassigned";
  assertTaskStatus(status, assigneeId);

  const now = timestamp();
  const id = crypto.randomUUID();
  await taskTransaction(async (tx) => {
    await tx.insert(eventTasks).values({
      id,
      eventId: eventCircle.id,
      parentTaskId: input.parentTaskId ?? null,
      roleId: input.roleId ?? null,
      title,
      description: input.description?.trim() ?? "",
      assigneeId,
      status,
      dueAt: input.dueAt ?? null,
      createdById: input.actorId,
      createdAt: now,
      updatedAt: now,
    });
    if(input.prereqId){
      const [dep] = await tx.select().from(eventTasks).where(eq(eventTasks.id,input.prereqId));
      if(!perms.canManageCircle || !dep || dep.eventId!==input.eventId || dep.deletedAt || dep.status==="cancelled")
        throw Error("پیش‌نیاز معتبر همین رویداد را انتخاب کنید.");
      await tx.insert(prerequisites).values({taskId:id,requiresId:dep.id});
    }
    if (assigneeId) {
      await tx.insert(taskAssignments).values({
        id: crypto.randomUUID(),
        taskId: id,
        assigneeId,
        assignedById: input.actorId,
        assignedAt: now,
      });
      if (assigneeId !== input.actorId) {
        await recordNotification(tx, {
          recipientId: assigneeId,
          circleId: eventCircle.id,
          type: "task_assigned",
          title: `تسک جدید در ${eventCircle.title}`,
          body: `تسک «${title}» به شما محول شد.`,
        });
      }
    }
    await tx.insert(systemAudit).values({
      id: crypto.randomUUID(),
      circleId: eventCircle.id,
      actorId: input.actorId,
      entityType: "task",
      entityId: id,
      action: "task.created",
      afterJson: JSON.stringify({ title, assigneeId, status, parentTaskId: input.parentTaskId ?? null }),
      createdAt: now,
    });
  });

  return id;
}

export async function updateEventTask(input: {
  actorId: string;
  taskId: string;
  title?: string;
  description?: string;
  dueAt?: string | null;
  roleId?: string | null;
}) {
  const [task] = await taskDb()
    .select()
    .from(eventTasks)
    .where(eq(eventTasks.id, input.taskId));
  if(!task||task.deletedAt) throw Error("تسک یافت نشد.");
  await assertEventCircle(task.eventId);

  const perms = await getCirclePermissions(input.actorId, task.eventId);
  const canEdit =
    Boolean(perms?.canManageCircle) ||
    (Boolean(task.roleId) && Boolean(perms?.canManageRole(task.roleId!)));
  if (!canEdit) throw new Error("مجوز ویرایش این تسک را ندارید.");

  const nextTitle = input.title !== undefined ? input.title.trim() : task.title;
  if (!nextTitle) throw new Error("عنوان تسک الزامی است.");
  const nextDesc =
    input.description !== undefined ? input.description.trim() : task.description;
  const nextDueAt = input.dueAt !== undefined ? input.dueAt : task.dueAt;
  const nextRoleId = input.roleId !== undefined ? input.roleId : task.roleId;

  if(!perms?.canManageCircle && nextRoleId!==task.roleId) throw Error("مجوز تغییر نقش ندارید.");
  if (nextRoleId && nextRoleId !== task.roleId && task.assigneeId &&
      !(await replacementMembers({...task, roleId:nextRoleId, assigneeId:null})).some(m=>m.id===task.assigneeId))
    throw Error("ابتدا مسئول را از تسک خارج کنید یا به نقش جدید اضافه کنید.");
  if (nextRoleId) {
    const [role] = await taskDb()
      .select({ circleId: circleRoles.circleId })
      .from(circleRoles)
      .where(eq(circleRoles.id, nextRoleId));
    if (!role || role.circleId !== task.eventId) {
      throw new Error("نقش کاری متعلق به این ایونت نیست.");
    }
  }

  const now = timestamp();
  await taskTransaction(async (tx) => {
    await tx
      .update(eventTasks)
      .set({
        title: nextTitle,
        description: nextDesc,
        dueAt: nextDueAt,
        roleId: nextRoleId,
        updatedAt: now,
      })
      .where(eq(eventTasks.id, task.id));
    await tx.insert(systemAudit).values({
      id: crypto.randomUUID(),
      circleId: task.eventId,
      actorId: input.actorId,
      entityType: "task",
      entityId: task.id,
      action: "task.updated",
      beforeJson: JSON.stringify({ title: task.title, dueAt: task.dueAt, roleId: task.roleId }),
      afterJson: JSON.stringify({ title: nextTitle, dueAt: nextDueAt, roleId: nextRoleId }),
      createdAt: now,
    });
  });
}

export async function assignEventTask(input: {
  actorId: string;
  taskId: string;
  assigneeId: string | null;
}) {
  const [task] = await taskDb()
    .select()
    .from(eventTasks)
    .where(eq(eventTasks.id, input.taskId));
  if(!task||task.deletedAt) throw Error("تسک یافت نشد.");
  await assertEventCircle(task.eventId);
  if (task.status === "completed" || task.status === "cancelled") {
    throw new Error("مسئول تسک تکمیل‌شده یا لغوشده قابل تغییر نیست.");
  }

  const perms = await getCirclePermissions(input.actorId, task.eventId);
  const canAssign =
    Boolean(perms?.canManageCircle) ||
    (Boolean(task.roleId) && Boolean(perms?.canManageRole(task.roleId!)));
  if (canAssign && task.status==="paused") throw Error("ابتدا تسک را از سر بگیرید.");
  if (!canAssign) throw new Error("مجوز تغییر مسئول این تسک را ندارید.");

  if (input.assigneeId) {
    const eligible = await replacementMembers(task);
    if (!eligible.some(m => m.id === input.assigneeId)) throw Error("مسئول جدید باید عضو فعال همین نقش و دایره باشد.");
  }

  const nextStatus = input.assigneeId ? "in_progress" : "unassigned";
  assertTaskStatus(nextStatus, input.assigneeId);

  const now = timestamp();
  await taskTransaction(async (tx) => {
    await closePending(tx,[task.id],now);
    if (task.assigneeId) {
      await tx
        .update(taskAssignments)
        .set({ endedAt: now })
        .where(
          and(
            eq(taskAssignments.taskId, task.id),
            eq(taskAssignments.assigneeId, task.assigneeId),
            isNull(taskAssignments.endedAt)
          )
        );
    }

    await tx
      .update(eventTasks)
      .set({
        assigneeId: input.assigneeId,
        status: nextStatus,
        updatedAt: now,
      })
      .where(eq(eventTasks.id, task.id));

    if (input.assigneeId) {
      await tx.insert(taskAssignments).values({
        id: crypto.randomUUID(),
        taskId: task.id,
        assigneeId: input.assigneeId,
        assignedById: input.actorId,
        assignedAt: now,
      });
      if (input.assigneeId !== input.actorId) {
        await recordNotification(tx, {
          recipientId: input.assigneeId,
          circleId: task.eventId,
          type: "task_reassigned",
          title: `واگذاری تسک: ${task.title}`,
          body: `مسئولیت تسک «${task.title}» به شما محول شد.`,
        });
      }
    }

    if (task.assigneeId && task.assigneeId !== input.assigneeId && task.assigneeId !== input.actorId) {
      await recordNotification(tx, {
        recipientId: task.assigneeId,
        circleId: task.eventId,
        type: "task_reassigned",
        title: `تغییر مسئول تسک: ${task.title}`,
        body: `مسئولیت تسک «${task.title}» تغییر کرد.`,
      });
    }

    await tx.insert(systemAudit).values({
      id: crypto.randomUUID(),
      circleId: task.eventId,
      actorId: input.actorId,
      entityType: "task",
      entityId: task.id,
      action: "task.assigned",
      beforeJson: JSON.stringify({ assigneeId: task.assigneeId, status: task.status }),
      afterJson: JSON.stringify({ assigneeId: input.assigneeId, status: nextStatus }),
      createdAt: now,
    });
  });
}

export async function completeEventTask(input: { actorId: string; taskId: string }) {
  const [task] = await taskDb()
    .select()
    .from(eventTasks)
    .where(eq(eventTasks.id, input.taskId));
  if(!task||task.deletedAt) throw Error("تسک یافت نشد.");
  await assertEventCircle(task.eventId);
  if (task.status === "cancelled") {
    throw new Error("تسک لغوشده قابل تکمیل نیست.");
  }
  if (task.status === "unassigned" || !task.assigneeId) {
    throw new Error("تسک بدون مسئول قابل تکمیل نیست؛ ابتدا مسئول آن را تعیین کنید.");
  }
  if (task.status === "paused") throw Error("ابتدا تسک را از سر بگیرید.");

  const perms = await getCirclePermissions(input.actorId, task.eventId);
  const canComplete =
    task.assigneeId === input.actorId ||
    Boolean(perms?.canManageCircle) ||
    (Boolean(task.roleId) && Boolean(perms?.canManageRole(task.roleId!)));
  if (canComplete && task.status==="completed") return;
  if (!canComplete) throw new Error("مجوز تکمیل این تسک را ندارید.");

  const now = timestamp();
  const [eventCircle] = await taskDb()
    .select({ ownerId: circles.ownerId, title: circles.title })
    .from(circles)
    .where(eq(circles.id, task.eventId));

  await taskTransaction(async (tx) => {
    await closePending(tx,[task.id],now);
    await tx
      .update(eventTasks)
      .set({ status: "completed", completedAt: now, updatedAt: now })
      .where(eq(eventTasks.id, task.id));
    if (eventCircle && eventCircle.ownerId !== input.actorId) {
      await recordNotification(tx, {
        recipientId: eventCircle.ownerId,
        circleId: task.eventId,
        type: "task_completed",
        title: `تکمیل تسک در ${eventCircle.title}`,
        body: `تسک «${task.title}» تکمیل شد.`,
      });
    }
    await tx.insert(systemAudit).values({
      id: crypto.randomUUID(),
      circleId: task.eventId,
      actorId: input.actorId,
      entityType: "task",
      entityId: task.id,
      action: "task.completed",
      beforeJson: JSON.stringify({ status: task.status }),
      afterJson: JSON.stringify({ status: "completed", completedAt: now }),
      createdAt: now,
    });
  });
}

/**
 * Per §7.6: Only the responsible Owner (or role Mentor) can cancel a task.
 */
export async function cancelEventTask(input: { actorId: string; taskId: string }) {
  const [task] = await taskDb()
    .select()
    .from(eventTasks)
    .where(eq(eventTasks.id, input.taskId));
  if(!task||task.deletedAt) throw Error("تسک یافت نشد.");
  await assertEventCircle(task.eventId);
  if (task.status === "completed") throw Error("تسک تکمیل‌شده قابل لغو نیست.");
  if (task.status === "cancelled") return;
  if (task.status === "unassigned" || !task.assigneeId) {
    throw new Error("قید SQL اجازهٔ لغو تسک بدون مسئول را مستقیماً نمی‌دهد؛ برای ثبت وضعیت لغو، ابتدا مسئول را مشخص یا نگه‌داری کنید.");
  }

  const perms = await getCirclePermissions(input.actorId, task.eventId);
  if (!perms?.canManageCircle) {
    throw new Error("لغو تسک فقط توسط Owner مربوطه مجاز است.");
  }

  const now = timestamp();
  await taskTransaction(async (tx) => {
    await closePending(tx,[task.id],now);
    await tx
      .update(eventTasks)
      .set({ status: "cancelled", updatedAt: now })
      .where(eq(eventTasks.id, task.id));
    if (task.assigneeId && task.assigneeId !== input.actorId) {
      await recordNotification(tx, {
        recipientId: task.assigneeId,
        circleId: task.eventId,
        type: "task_cancelled",
        title: `لغو تسک: ${task.title}`,
        body: `تسک «${task.title}» توسط Owner مربوطه لغو شد.`,
      });
    }
    await tx.insert(systemAudit).values({
      id: crypto.randomUUID(),
      circleId: task.eventId,
      actorId: input.actorId,
      entityType: "task",
      entityId: task.id,
      action: "task.cancelled",
      beforeJson: JSON.stringify({ status: task.status }),
      afterJson: JSON.stringify({ status: "cancelled" }),
      createdAt: now,
    });
  });
}

export async function resumeEventTask(input: { actorId: string; taskId: string }) {
  const [task] = await taskDb()
    .select()
    .from(eventTasks)
    .where(eq(eventTasks.id, input.taskId));
  if(!task||task.deletedAt) throw Error("تسک یافت نشد.");
  await assertEventCircle(task.eventId);
  if (task.status !== "paused") {
    throw new Error("فقط تسک‌های متوقف‌شده (Paused) قابل ازسرگیری هستند.");
  }

  const perms = await getCirclePermissions(input.actorId, task.eventId);
  const canResume =
    task.assigneeId === input.actorId ||
    Boolean(perms?.canManageCircle) ||
    (Boolean(task.roleId) && Boolean(perms?.canManageRole(task.roleId!)));
  if (!canResume) throw new Error("مجوز ازسرگیری این تسک را ندارید.");

  const now = timestamp();
  await taskTransaction(async (tx) => {
    await tx
      .update(eventTasks)
      .set({ status: "in_progress", updatedAt: now })
      .where(eq(eventTasks.id, task.id));
    await tx.insert(systemAudit).values({
      id: crypto.randomUUID(),
      circleId: task.eventId,
      actorId: input.actorId,
      entityType: "task",
      entityId: task.id,
      action: "task.resumed",
      beforeJson: JSON.stringify({ status: "paused" }),
      afterJson: JSON.stringify({ status: "in_progress" }),
      createdAt: now,
    });
  });
}

/**
 * Per §7.7: Submitting a pause/withdrawal request NEVER changes task status by itself.
 * It routes to the nearest responsible Mentor or Circle Owner.
 */
export async function submitTaskRequest(input: {
  actorId: string;
  taskId: string;
  kind: "pause" | "withdrawal";
  reason: string;
}) {
  const reason = input.reason.trim();
  if (!reason) throw new Error("دلیل درخواست الزامی است.");

  const [task] = await taskDb()
    .select()
    .from(eventTasks)
    .where(eq(eventTasks.id, input.taskId));
  if(!task||task.deletedAt) throw Error("تسک یافت نشد.");
  await assertEventCircle(task.eventId);
  if (task.assigneeId !== input.actorId) {
    throw new Error("فقط مسئول فعلی تسک می‌تواند درخواست وقفه یا انصراف ثبت کند.");
  }
  if (task.status !== "in_progress" && task.status !== "paused") {
    throw new Error("برای تسک تکمیل‌شده، لغوشده یا بدون مسئول نمی‌توان درخواست ثبت کرد.");
  }

  const [existingPending] = await taskDb()
    .select({ id: taskRequests.id })
    .from(taskRequests)
    .where(and(eq(taskRequests.taskId, task.id), eq(taskRequests.status, "pending")));
  if (existingPending) {
    throw new Error("یک درخواست در حال بررسی برای این تسک قبلاً ثبت شده است.");
  }

  const reviewerId = await findNearestTaskReviewer({
    eventId: task.eventId,
    roleId: task.roleId,
  });

  const now = timestamp();
  const id = crypto.randomUUID();
  const kindLabel = input.kind === "pause" ? "وقفه" : "انصراف";

  await taskTransaction(async (tx) => {
    await tx.insert(taskRequests).values({
      id,
      taskId: task.id,
      requesterId: input.actorId,
      reviewerId,
      kind: input.kind,
      status: "pending",
      reason,
      createdAt: now,
    });
    if (reviewerId !== input.actorId) {
      await recordNotification(tx, {
        recipientId: reviewerId,
        circleId: task.eventId,
        type: "task_request_submitted",
        title: `درخواست ${kindLabel} برای «${task.title}»`,
        body: reason,
      });
    }
    await tx.insert(systemAudit).values({
      id: crypto.randomUUID(),
      circleId: task.eventId,
      actorId: input.actorId,
      entityType: "task_request",
      entityId: id,
      action: "task_request.submitted",
      afterJson: JSON.stringify({ taskId: task.id, kind: input.kind, reviewerId }),
      createdAt: now,
    });
  });

  return id;
}

export async function replacementMembers(task: {
  eventId: string; roleId: string | null; assigneeId: string | null;
}) {
  const members = await taskDb().selectDistinct({ id: systemUsers.id, name: systemUsers.fullName })
    .from(circleMemberships)
    .innerJoin(systemUsers, eq(systemUsers.id, circleMemberships.userId))
    .where(and(
      eq(circleMemberships.circleId, task.eventId), isNull(circleMemberships.leftAt),
      eq(systemUsers.isActive, true),
      task.roleId ? inArray(systemUsers.id, taskDb().select({ id: roleMembers.userId })
        .from(roleMembers).where(and(eq(roleMembers.roleId, task.roleId), isNull(roleMembers.leftAt)))) : undefined
    ));
  return members.filter(m => m.id !== task.assigneeId);
}

export async function resolveTaskRequest(input: {
  actorId: string;
  requestId: string;
  decision: "approved" | "rejected" | "reassigned";
  decisionNote?: string;
  newAssigneeId?: string;
}) {
  const [reqRow] = await taskDb()
    .select()
    .from(taskRequests)
    .where(eq(taskRequests.id, input.requestId));
  if (!reqRow) throw new Error("درخواست یافت نشد.");
  if (reqRow.status !== "pending") {
    throw new Error("این درخواست قبلاً تعیین تکلیف شده است.");
  }

  const [task] = await taskDb()
    .select()
    .from(eventTasks)
    .where(eq(eventTasks.id, reqRow.taskId));
  if(!task||task.deletedAt) throw Error("تسک یافت نشد.");
  await assertEventCircle(task.eventId);

  if (input.actorId === reqRow.requesterId || input.actorId !== await findNearestTaskReviewer(task)) {
    throw new Error("فقط مسئول مستقیم رسیدگی مجاز به تصمیم‌گیری است.");
  }
  if (task.assigneeId !== reqRow.requesterId || !["in_progress", "paused"].includes(task.status)) {
    throw new Error("وضعیت یا مسئول تسک تغییر کرده است.");
  }
  if (input.decision === "reassigned") {
    const candidates = await replacementMembers(task);
    if (!input.newAssigneeId || !candidates.some(m => m.id === input.newAssigneeId)) {
      throw new Error("جایگزین باید عضو فعال دیگری با نقش مشابه در همین دایره باشد.");
    }
  }

  const now = timestamp();
  const note = input.decisionNote?.trim() || null;

  await taskTransaction(async (tx) => {
    const [claimed] = await tx
      .update(taskRequests)
      .set({
        reviewerId: input.actorId,
        status: input.decision,
        decisionNote: note,
        resolvedAt: now,
      })
      .where(and(eq(taskRequests.id, reqRow.id), eq(taskRequests.status, "pending")))
      .returning({ id: taskRequests.id });
    if (!claimed) throw new Error("این درخواست قبلاً تعیین تکلیف شده است.");
    const [live] = await tx.select().from(eventTasks).where(eq(eventTasks.id, task.id));
    if (!live || live.deletedAt || live.status !== task.status || live.assigneeId !== reqRow.requesterId ||
        live.roleId !== task.roleId || live.eventId !== task.eventId) {
      throw new Error("تسک هم‌زمان تغییر کرده است. صفحه را تازه کنید.");
    }

    if (input.decision === "approved") {
      if (reqRow.kind === "pause") {
        await tx
          .update(eventTasks)
          .set({ status: "paused", updatedAt: now })
          .where(eq(eventTasks.id, task.id));
      } else {
        // Withdrawal approved -> unassign task
        await tx
          .update(eventTasks)
          .set({ assigneeId: null, status: "unassigned", updatedAt: now })
          .where(eq(eventTasks.id, task.id));
        await tx
          .update(taskAssignments)
          .set({ endedAt: now })
          .where(
            and(
              eq(taskAssignments.taskId, task.id),
              eq(taskAssignments.assigneeId, reqRow.requesterId),
              isNull(taskAssignments.endedAt)
            )
          );
      }
    } else if (input.decision === "reassigned" && input.newAssigneeId) {
      await tx
        .update(taskAssignments)
        .set({ endedAt: now })
        .where(
          and(
            eq(taskAssignments.taskId, task.id),
            eq(taskAssignments.assigneeId, reqRow.requesterId),
            isNull(taskAssignments.endedAt)
          )
        );
      await tx
        .update(eventTasks)
        .set({
          assigneeId: input.newAssigneeId,
          status: "in_progress",
          updatedAt: now,
        })
        .where(eq(eventTasks.id, task.id));
      await tx.insert(taskAssignments).values({
        id: crypto.randomUUID(),
        taskId: task.id,
        assigneeId: input.newAssigneeId,
        assignedById: input.actorId,
        assignedAt: now,
      });
      await recordNotification(tx, {
        recipientId: input.newAssigneeId,
        circleId: task.eventId,
        type: "task_reassigned",
        title: `واگذاری تسک: ${task.title}`,
        body: `تسک «${task.title}» به شما واگذار شد.`,
      });
    }

    const decisionLabel =
      input.decision === "approved"
        ? "تأیید"
        : input.decision === "rejected"
          ? "رد"
          : "به عضو دیگری واگذار";

    await recordNotification(tx, {
      recipientId: reqRow.requesterId,
      circleId: task.eventId,
      type: "task_request_resolved",
      title: `پاسخ درخواست برای «${task.title}»`,
      body: `درخواست شما ${decisionLabel} شد.${note ? ` (${note})` : ""}`,
    });

    await tx.insert(systemAudit).values({
      id: crypto.randomUUID(),
      circleId: task.eventId,
      actorId: input.actorId,
      entityType: "task_request",
      entityId: reqRow.id,
      action: `task_request.${input.decision}`,
      afterJson: JSON.stringify({
        decision: input.decision,
        newAssigneeId: input.newAssigneeId ?? null,
      }),
      createdAt: now,
    });
  });
}

export async function listTasksForUser(
  actorId: string,
  filters?: { termId?: string; eventId?: string; scope?: "mine" | "managed" | "all"; status?: string }
) {
  const visibleCircles = await getVisibleCirclesForUser(actorId);
  const viewableIds = visibleCircles
    .filter((c) => c.permissions.canView && (!filters?.termId || c.circle.termId === filters.termId))
    .map((c) => c.circle.id);

  if (filters?.eventId) {
    if (!viewableIds.includes(filters.eventId)) {
      throw new Error("دسترسی به تسک‌های این Circle ندارید.");
    }
  }

  const circleIdsToQuery = filters?.eventId ? [filters.eventId] : viewableIds;
  if (circleIdsToQuery.length === 0) return [];

  const [rows, usersRows, rolesRows] = await Promise.all([
    systemDb
      .select()
      .from(eventTasks)
      .where(inArray(eventTasks.eventId, circleIdsToQuery))
      .orderBy(sql`coalesce(${eventTasks.position}, 2147483647)`, desc(eventTasks.updatedAt), eventTasks.id),
    systemDb
      .select({ id: systemUsers.id, fullName: systemUsers.fullName })
      .from(systemUsers),
    systemDb
      .select({ id: circleRoles.id, title: circleRoles.title })
      .from(circleRoles)
      .where(inArray(circleRoles.circleId, circleIdsToQuery)),
  ]);

  const userMap = new Map(usersRows.map((u) => [u.id, u.fullName]));
  const roleMap = new Map(rolesRows.map((r) => [r.id, r.title]));
  const circleMap = new Map(visibleCircles.map((v) => [v.circle.id, v]));
  const subtaskStats = new Map<string, { total: number; done: number }>();
  for (const r of rows) {
    if (!r.deletedAt && r.parentTaskId) {
      const st = subtaskStats.get(r.parentTaskId) ?? { total: 0, done: 0 };
      st.total += 1;
      if (r.status === "completed") st.done += 1;
      subtaskStats.set(r.parentTaskId, st);
    }
  }

  return rows
    .filter((t) => {
      const scope=circleMap.get(t.eventId);
      if(t.deletedAt || !(scope?.permissions.canManageCircle || t.assigneeId===actorId || (scope?.isMember && t.roleId && scope.mentoredRoleIds.includes(t.roleId))))return false;
      if (filters?.status && t.status !== filters.status) return false;
      if (filters?.scope === "mine") return t.assigneeId === actorId;
      if (filters?.scope === "managed") {
        const entry = circleMap.get(t.eventId);
        return Boolean(
          entry?.permissions.canManageCircle ||
            (t.roleId && entry?.mentoredRoleIds.includes(t.roleId))
        );
      }
      return true;
    })
    .map((t) => {
      const sub = subtaskStats.get(t.id);
      return {
        ...t,
        eventTitle: circleMap.get(t.eventId)?.circle.title ?? "",
        assigneeName: t.assigneeId ? userMap.get(t.assigneeId) ?? null : null,
        roleTitle: t.roleId ? roleMap.get(t.roleId) ?? null : null,
        subtasksTotal: sub?.total ?? 0,
        subtasksDone: sub?.done ?? 0,
      };
    });
}

export async function listRequestsForUser(
  actorId: string,
  opts?: { role?: "reviewer" | "requester" | "all"; status?: string }
) {
  const rows = await systemDb
    .select()
    .from(taskRequests)
    .orderBy(desc(taskRequests.createdAt));

  const taskIds = Array.from(new Set(rows.map((r) => r.taskId)));
  if (taskIds.length === 0) return [];

  const [taskRows, userRows, visibleCircles] = await Promise.all([
    systemDb.select().from(eventTasks).where(inArray(eventTasks.id, taskIds)),
    systemDb
      .select({ id: systemUsers.id, fullName: systemUsers.fullName })
      .from(systemUsers),
    getVisibleCirclesForUser(actorId),
  ]);

  const taskMap = new Map(taskRows.map((t) => [t.id, t]));
  const userMap = new Map(userRows.map((u) => [u.id, u.fullName]));
  const circleMap = new Map(visibleCircles.map((v) => [v.circle.id, v]));

  return rows
    .filter((r) => {
      if (opts?.status && r.status !== opts.status) return false;
      const task = taskMap.get(r.taskId);
      const circleEntry = task ? circleMap.get(task.eventId) : undefined;
      const isAncestorManager = Boolean(circleEntry?.permissions.canManageCircle);

      if (opts?.role === "reviewer") {
        return r.reviewerId === actorId || isAncestorManager;
      }
      if (opts?.role === "requester") return r.requesterId === actorId;
      return r.reviewerId === actorId || r.requesterId === actorId || isAncestorManager;
    })
    .map((r) => {
      const task = taskMap.get(r.taskId);
      return {
        ...r,
        taskTitle: task?.title ?? "",
        eventId: task?.eventId ?? "",
        eventTitle: task ? circleMap.get(task.eventId)?.circle.title ?? "" : "",
        requesterName: userMap.get(r.requesterId) ?? "",
        reviewerName: userMap.get(r.reviewerId) ?? "",
      };
    });
}
