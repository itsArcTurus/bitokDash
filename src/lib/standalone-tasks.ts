import { standaloneWritable, withinPeriod } from "./period";
  import { and, desc, eq, isNotNull, isNull } from "drizzle-orm";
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
        .orderBy(desc(standaloneTasks.updatedAt)),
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
      return t.assigneeId === actorId;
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
        bitTitle: bit?.title ?? "انجمن (عمومی)",
        bitSlug: bit?.slug ?? null,
        assigneeName: t.assigneeId ? userMap.get(t.assigneeId) ?? null : null,
        creatorName: userMap.get(t.createdById) ?? "سیستم",
        canManage,
        canComplete,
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

  const assigneeId = input.assigneeId || null;
  if (assigneeId) {
    await assertValidAssignee(assigneeId, bitId);
  }

  const now = nowIso();
  const id = crypto.randomUUID();
  await systemDb.insert(standaloneTasks).values({
    id,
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
