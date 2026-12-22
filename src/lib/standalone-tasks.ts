import { standaloneWritable, withinPeriod } from "./period";
  import { and, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { systemDb } from "@/db/system-db";
import {
  circleMemberships,
  circles,
  standaloneTasks, systemTerms,
  systemUsers,
} from "@/db/system-schema";
import { isSystemSecretary } from "./system-permissions";

const nowIso = () => new Date().toISOString();

async function getUserScope(actorId: string) {
  const [isSecretary, bitRows] = await Promise.all([
    isSystemSecretary(actorId),
    systemDb.select().from(circles).where(eq(circles.kind, "bit")),
  ]);
  const ownedBitIds = new Set(
    bitRows.filter((b) => b.ownerId === actorId).map((b) => b.id)
  );
  const bitMap = new Map(bitRows.map((b) => [b.id, b]));
  return { isSecretary, ownedBitIds, bitMap };
}

async function assertValidAssignee(
  assigneeId: string,
  bitId: string | null
): Promise<void> {
  const [user] = await systemDb
    .select({ id: systemUsers.id })
    .from(systemUsers)
    .where(and(eq(systemUsers.id, assigneeId), eq(systemUsers.isActive, true)));
  if (!user) throw new Error("کاربر فعال یافت نشد.");

  if (bitId) {
    const [bit] = await systemDb
      .select({ ownerId: circles.ownerId })
      .from(circles)
      .where(eq(circles.id, bitId));
    if (bit?.ownerId === assigneeId) return;

    const [mem] = await systemDb
      .select({ id: circleMemberships.id })
      .from(circleMemberships)
      .where(
        and(
          eq(circleMemberships.circleId, bitId),
          eq(circleMemberships.userId, assigneeId),
          isNull(circleMemberships.leftAt)
        )
      );
    if (!mem) {
      throw new Error("مسئول تسک باید عضو فعال همین بیت باشد.");
    }
  }
}

export async function listStandaloneTasksForUser(
  actorId: string,
  options?: { deletedOnly?: boolean; termId?: string | null }
) {
  const [{ isSecretary, ownedBitIds, bitMap }, rows, usersRows] =
    await Promise.all([
      getUserScope(actorId),
      systemDb
        .select()
        .from(standaloneTasks)
        .where(
          options?.deletedOnly
            ? isNotNull(standaloneTasks.deletedAt)
            : isNull(standaloneTasks.deletedAt)
        )
        .orderBy(sql`coalesce(${standaloneTasks.position}, 2147483647)`, desc(standaloneTasks.updatedAt), standaloneTasks.id),
      systemDb
        .select({ id: systemUsers.id, fullName: systemUsers.fullName })
        .from(systemUsers),
    ]);

  const userMap = new Map(usersRows.map((u) => [u.id, u.fullName]));

  const periods = await systemDb.select().from(systemTerms);
  const selected = periods.find(p=>p.id === options?.termId);
  const current = periods.find(p=>p.isActive);
  return rows
    .filter(t=>!options?.termId || withinPeriod(t.createdAt,selected))
    .filter((t) => {
      if (options?.deletedOnly) {
        return isSecretary || Boolean(t.bitId && ownedBitIds.has(t.bitId));
      }
      if (isSecretary) return true;
      if (t.bitId && ownedBitIds.has(t.bitId)) return true;
      return t.assigneeId === actorId || Boolean(t.steps?.some(step => step.assigneeId === actorId));
    })
    .map((t) => {
      const bit = t.bitId ? bitMap.get(t.bitId) : undefined;
      const writable = !periods.length || withinPeriod(t.createdAt,current);
      const canManage = writable && (isSecretary || Boolean(t.bitId && ownedBitIds.has(t.bitId)));
      const isAssignee = writable && t.assigneeId === actorId;
      const canComplete =
        t.status !== "cancelled" &&
        Boolean(t.assigneeId) &&
        (canManage || isAssignee);

      return {
        ...t,
        stepNames: Object.fromEntries((t.steps ?? []).map(step => [step.assigneeId, userMap.get(step.assigneeId) ?? ""])),
        bitTitle: bit?.title ?? "انجمن (عمومی)",
        bitSlug: bit?.slug ?? null,
        assigneeName: t.assigneeId ? userMap.get(t.assigneeId) ?? null : null,
        creatorName: userMap.get(t.createdById) ?? "سیستم",
        canManage,
        canComplete: canComplete && !t.steps?.length,
        canChangeStatus: canManage || isAssignee,
      };
    });
}

export async function createStandaloneTask(input: {
  actorId: string;
  bitId?: string | null;
  title: string;
  description?: string;
  assigneeId?: string | null;
  dueAt?: string | null;
  steps?: Array<{ title: string; assigneeId: string }>;
}) {
  await standaloneWritable();
  const title = input.title.trim();
  if (!title) throw new Error("عنوان تسک الزامی است.");

  const { isSecretary, ownedBitIds, bitMap } = await getUserScope(input.actorId);
  const bitId = input.bitId || null;

  if (bitId) {
    if (!bitMap.has(bitId)) throw new Error("بیت انتخاب‌شده معتبر نیست.");
    if (!isSecretary && !ownedBitIds.has(bitId)) {
      throw new Error("فقط دبیر یا هد همان بیت می‌تواند در این بیت تسک تکی بسازد.");
    }
  } else if (!isSecretary) {
    throw new Error("فقط دبیر انجمن می‌تواند تسک تکی عمومی بسازد.");
  }

  if (input.steps && !bitId) throw Error("بیت را انتخاب کنید.");
  for (const step of input.steps ?? []) await assertValidAssignee(step.assigneeId, bitId);
  const steps = input.steps ? input.steps.map(step => ({ ...step, id: crypto.randomUUID(), completed: false })) : null;
  const assigneeId = steps?.[0]?.assigneeId ?? input.assigneeId ?? null;
  if (assigneeId) {
    await assertValidAssignee(assigneeId, bitId);
  }

  const now = nowIso();
  const id = crypto.randomUUID();
  await systemDb.insert(standaloneTasks).values({
    id,
    steps,
    bitId,
    title,
    description: input.description?.trim() ?? "",
    assigneeId,
    status: assigneeId ? "in_progress" : "unassigned",
    dueAt: input.dueAt ?? null,
    createdById: input.actorId,
    createdAt: now,
    updatedAt: now,
  });

  return id;
}

export async function reorderBitWork(actorId: string, taskId: string, beforeId: string) {
  const tasks = await listStandaloneTasksForUser(actorId);
  const task = tasks.find(item => item.id === taskId);
  const target = tasks.find(item => item.id === beforeId);
  if (!task?.canManage || !target?.canManage || !task.bitId || target.bitId !== task.bitId || !task.steps || !target.steps)
    throw Error("مجوز مرتب‌سازی این کارها را ندارید.");
  if (taskId === beforeId) return;
  const order = tasks.filter(item => item.bitId === task.bitId && item.steps && item.id !== taskId).map(item => item.id);
  order.splice(order.indexOf(beforeId), 0, taskId);
  await systemDb.transaction(async tx => {
    for (const [position, id] of order.entries()) {
      await tx.update(standaloneTasks).set({ position }).where(eq(standaloneTasks.id, id));
    }
  });
}

export async function updateBitSteps(actorId: string, taskId: string, action: { add: {title: string; assigneeId: string; requiresId?: string | null} } | { complete: string } | { order: string[] } | { remove: string } | { stepId: string; requiresId: string | null }) {
  const task = (await listStandaloneTasksForUser(actorId)).find(item => item.id === taskId);
  if (!task?.steps || !(["in_progress", "unassigned"].includes(task.status) || (task.status === "completed" && ("add" in action || "remove" in action)))) throw Error("کار فعال یافت نشد.");
  const steps = task.steps;
  const current = steps.find(step => !step.completed);
  if ("add" in action) {
    if (!task.canManage) throw Error("مجوز افزودن تسک را ندارید.");
    const title = action.add.title.trim();
    if (!title || title.length > 160 || steps.length >= 30) throw Error("عنوان یا تعداد تسک‌ها معتبر نیست.");
    await assertValidAssignee(action.add.assigneeId, task.bitId);
    steps.push({ ...action.add, title, id: crypto.randomUUID(), completed: false });
  } else if ("complete" in action) {
    if (!current) {
      if (steps.length || !task.canManage || action.complete !== "") throw Error("مجوز تکمیل این کار را ندارید.");
      const result = await systemDb.update(standaloneTasks).set({ assigneeId: actorId, status: "completed", completedAt: nowIso(), updatedAt: nowIso() })
        .where(and(eq(standaloneTasks.id, task.id), eq(standaloneTasks.updatedAt, task.updatedAt), isNull(standaloneTasks.deletedAt))).returning({ id: standaloneTasks.id });
      if (!result.length) throw Error("کار تغییر کرده است. دوباره تلاش کنید.");
      return;
    }
    if (!task.canChangeStatus || action.complete !== current.id) throw Error("مجوز تکمیل این گام را ندارید.");
    current.completed = true;
    current.completedAt = nowIso();
  } else if ("remove" in action || "stepId" in action) {
    if (!task.canManage) throw Error("مجوز تغییر گام را ندارید.");
    const index = steps.findIndex(step => step.id === ("remove" in action ? action.remove : action.stepId) && ("remove" in action || !step.completed));
    if (index < 0) throw Error("گام فعال یافت نشد.");
    if ("remove" in action) {
      for (const dependent of steps) {
        if (dependent.requiresId === action.remove) dependent.requiresId = null;
      }
      steps.splice(index, 1);
    } else {
      steps[index].requiresId = action.requiresId;
    }
  } else {
    if (!task.canManage) throw Error("مجوز تغییر ترتیب را ندارید.");
    const pending = steps.filter(step => !step.completed);
    if (pending.length !== action.order.length || new Set(action.order).size !== pending.length ||
        action.order.some(id => !pending.some(step => step.id === id))) throw Error("ترتیب گام‌ها معتبر نیست.");
    steps.splice(0, steps.length, ...steps.filter(step => step.completed), ...action.order.map(id => pending.find(step => step.id === id)!));
  }
  for (const [index, step] of steps.entries()) {
    if (step.requiresId && !steps.slice(0, index).some(candidate => candidate.id === step.requiresId))
      throw Error("پیش‌نیاز «" + step.title + "» باید قبل از آن قرار بگیرد.");
  }
  const next = steps.find(step => !step.completed);
  if (next) await assertValidAssignee(next.assigneeId, task.bitId);
  const updated = await systemDb.update(standaloneTasks).set({ steps, assigneeId: next?.assigneeId ?? (steps.at(-1)?.assigneeId ?? null),
    status: next ? "in_progress" : steps.length ? "completed" : "unassigned", completedAt: "remove" in action && task.completedAt ? task.completedAt : next || !steps.length ? null : (task.completedAt ?? nowIso()), updatedAt: nowIso() })
    .where(and(eq(standaloneTasks.id, task.id), eq(standaloneTasks.updatedAt, task.updatedAt), isNull(standaloneTasks.deletedAt))).returning({ id: standaloneTasks.id });
  if (!updated.length) throw Error("کار تغییر کرده است. دوباره تلاش کنید.");
}

export async function updateStandaloneTask(input: {
  actorId: string;
  taskId: string;
  action?: "complete" | "pause" | "resume" | "cancel" | "assign" | "edit" | "restore";
  title?: string;
  description?: string;
  dueAt?: string | null;
  assigneeId?: string | null;
}) {
  if (input.action === "restore") {
    const [deletedTask] = await systemDb
      .select()
      .from(standaloneTasks)
      .where(and(eq(standaloneTasks.id, input.taskId), isNotNull(standaloneTasks.deletedAt)));
    if (!deletedTask) throw new Error("تسک حذف‌شده یافت نشد.");
    await standaloneWritable(deletedTask.createdAt);
    const { isSecretary, ownedBitIds } = await getUserScope(input.actorId);
    const canRestore =
      isSecretary || Boolean(deletedTask.bitId && ownedBitIds.has(deletedTask.bitId));
    if (!canRestore) throw new Error("مجوز بازیابی این تسک را ندارید.");
    await systemDb
      .update(standaloneTasks)
      .set({ deletedAt: null, updatedAt: nowIso() })
      .where(eq(standaloneTasks.id, deletedTask.id));
    return;
  }

  const [task] = await systemDb
    .select()
    .from(standaloneTasks)
    .where(and(eq(standaloneTasks.id, input.taskId), isNull(standaloneTasks.deletedAt)));
  if (!task) throw new Error("تسک یافت نشد.");
  await standaloneWritable(task.createdAt);

  const { isSecretary, ownedBitIds } = await getUserScope(input.actorId);
  const canManage =
    isSecretary || Boolean(task.bitId && ownedBitIds.has(task.bitId));
  const isAssignee = task.assigneeId === input.actorId;
  if (task.steps?.length && (input.action === "complete" || input.assigneeId !== undefined)) throw Error("مسئول و تکمیل این کار از طریق گام‌ها تعیین می‌شود.");
  const now = nowIso();

  if (input.action === "complete") {
    if (!canManage && !isAssignee) throw new Error("مجوز تکمیل این تسک را ندارید.");
    if (!task.assigneeId) throw new Error("تسک بدون مسئول قابل تکمیل نیست.");
    if (task.status === "cancelled") throw new Error("تسک لغوشده قابل تکمیل نیست.");
    await systemDb
      .update(standaloneTasks)
      .set({ status: "completed", completedAt: now, updatedAt: now })
      .where(eq(standaloneTasks.id, task.id));
    return;
  }

  if (input.action === "pause") {
    if (!canManage && !isAssignee) throw new Error("مجوز توقف این تسک را ندارید.");
    if (task.status === "completed" || task.status === "cancelled" || task.status === "unassigned") {
      throw new Error("این تسک در وضعیت فعلی قابل توقف نیست.");
    }
    await systemDb
      .update(standaloneTasks)
      .set({ status: "paused", updatedAt: now })
      .where(eq(standaloneTasks.id, task.id));
    return;
  }

  if (input.action === "resume") {
    if (!canManage && !isAssignee) throw new Error("مجوز ازسرگیری این تسک را ندارید.");
    if (task.status !== "paused") throw new Error("فقط تسک متوقف قابل ازسرگیری است.");
    await systemDb
      .update(standaloneTasks)
      .set({ status: "in_progress", updatedAt: now })
      .where(eq(standaloneTasks.id, task.id));
    return;
  }

  if (input.action === "cancel") {
    if (!canManage) throw new Error("مجوز لغو این تسک را ندارید.");
    if (task.status === "completed") throw new Error("تسک تکمیل‌شده قابل لغو نیست.");
    if (task.status === "unassigned") {
      throw new Error("تسک بدون مسئول را می‌توانید حذف کنید.");
    }
    await systemDb
      .update(standaloneTasks)
      .set({ status: "cancelled", updatedAt: now })
      .where(eq(standaloneTasks.id, task.id));
    return;
  }

  if (!canManage) {
    throw new Error("فقط دبیر یا هد بیت مجاز به ویرایش یا واگذاری این تسک است.");
  }

  const nextAssigneeId =
    input.assigneeId !== undefined ? input.assigneeId : task.assigneeId;
  if (input.assigneeId !== undefined && nextAssigneeId) {
    await assertValidAssignee(nextAssigneeId, task.bitId);
  }

  const nextStatus =
    input.assigneeId !== undefined
      ? nextAssigneeId
        ? task.status === "unassigned"
          ? "in_progress"
          : task.status
        : "unassigned"
      : task.status;

  await systemDb
    .update(standaloneTasks)
    .set({
      title: input.title !== undefined ? input.title.trim() || task.title : task.title,
      description:
        input.description !== undefined ? input.description.trim() : task.description,
      dueAt: input.dueAt !== undefined ? input.dueAt : task.dueAt,
      assigneeId: nextAssigneeId,
      status: nextStatus,
      updatedAt: now,
    })
    .where(eq(standaloneTasks.id, task.id));
}

export async function deleteStandaloneTask(actorId: string, taskId: string) {
  const [task] = await systemDb
    .select()
    .from(standaloneTasks)
    .where(and(eq(standaloneTasks.id, taskId), isNull(standaloneTasks.deletedAt)));
  if (!task) throw new Error("تسک یافت نشد.");
  await standaloneWritable(task.createdAt);

  const { isSecretary, ownedBitIds } = await getUserScope(actorId);
  const canManage =
    isSecretary || Boolean(task.bitId && ownedBitIds.has(task.bitId));
  if (!canManage) {
    throw new Error("مجوز حذف این تسک را ندارید.");
  }

  const now = nowIso();
  await systemDb
    .update(standaloneTasks)
    .set({ deletedAt: now, updatedAt: now })
    .where(eq(standaloneTasks.id, task.id));
}
