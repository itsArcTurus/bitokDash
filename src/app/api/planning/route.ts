import { assertWritableCircle } from "@/lib/period";
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { z } from "zod";
import { systemDb as db } from "@/db/system-db";
import {
  circleRoles,
  eventTasks as tasks,
  prerequisites as links,
  systemAudit,
  taskRequests,
} from "@/db/system-schema";
import {
  getCurrentSystemUser,
  jsonErr,
  jsonOk,
  handleRouteError,
} from "@/lib/system-auth";
import { getVisibleCirclesForUser } from "@/lib/system-permissions";
import { eventPlan } from "@/lib/event-plan";
import { listTasksForUser } from "@/lib/system-tasks";

export async function GET(req: Request) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("وارد شوید", 401);
  const id = new URL(req.url).searchParams.get("eventId");
  const entries = await getVisibleCirclesForUser(user.id);
  if (!id) {
    const activeEntries = entries.filter(
      (e) =>
        e.circle.status === "active" &&
        (e.permissions.canManageCircle || e.mentoredRoleIds.length > 0)
    );
    if (activeEntries.length === 0) {
      return jsonOk({ removed: [] });
    }
    const ids = activeEntries.map((e) => e.circle.id);
    const entryMap = new Map(activeEntries.map((e) => [e.circle.id, e]));
    const [deletedRows, roleRows] = await Promise.all([
      db
        .select()
        .from(tasks)
        .where(and(inArray(tasks.eventId, ids), isNotNull(tasks.deletedAt))),
      db
        .select({ id: circleRoles.id, title: circleRoles.title })
        .from(circleRoles)
        .where(inArray(circleRoles.circleId, ids)),
    ]);
    const roleMap = new Map(roleRows.map((r) => [r.id, r.title]));
    const scopedDeleted = deletedRows
      .filter((t) => {
        const entry = entryMap.get(t.eventId);
        if (!entry) return false;
        if (entry.permissions.canManageCircle) return true;
        return Boolean(t.roleId && entry.mentoredRoleIds.includes(t.roleId));
      })
      .map((t) => {
        const entry = entryMap.get(t.eventId);
        return {
          ...t,
          eventTitle: entry?.circle.title ?? "رویداد",
          roleTitle: t.roleId ? roleMap.get(t.roleId) ?? null : null,
        };
      });
    return jsonOk({ removed: scopedDeleted });
  }
  const scope = entries.find((e) => e.circle.id === id);
  if (
    !scope?.permissions.canView ||
    !(scope.permissions.canManageCircle || scope.mentoredRoleIds.length)
  )
    return jsonErr("مجوز ندارید", 403);
  const rows = (
    await listTasksForUser(user.id, { eventId: id, scope: "managed" })
  ).filter((t) => t.status !== "cancelled");
  const ids = rows.map((t) => t.id);
  const edges = ids.length
    ? await db.select().from(links).where(inArray(links.taskId, ids))
    : [];
  const visible = edges.filter((e) => ids.includes(e.requiresId));
  return jsonOk({
    edges: visible,
    incomplete: visible.length !== edges.length,
  });
}
const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("plan"),
    id: z.string(),
    durationDays: z.coerce.number().int().min(1).max(3650).nullable().optional(),
    dueAt: z.string().datetime().nullable().optional(),
    requires: z.array(z.string()).max(500),
  }),
  z.object({ action: z.literal("remove"), id: z.string() }),
  z.object({ action: z.literal("restore"), id: z.string() }),
]);
export async function POST(req: Request) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("وارد شوید", 401);
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonErr("اطلاعات نامعتبر است");
  const input = parsed.data;
  const [task] = await db.select().from(tasks).where(eq(tasks.id, input.id));
  const scope = (await getVisibleCirclesForUser(user.id)).find(
    (e) => e.circle.id === task?.eventId,
  );
  const allowedByMentor =
    input.action !== "plan" &&
    Boolean(task?.roleId && scope?.mentoredRoleIds.includes(task.roleId));
  if (
    !scope ||
    scope.circle.status !== "active" ||
    (!scope.permissions.canManageCircle && !allowedByMentor)
  )
    return jsonErr("مجوز ندارید", 403);
  const now = new Date().toISOString();
  try {
    await db.transaction(async (tx) => {
      await assertWritableCircle(task.eventId,false,tx);
      const all = await tx
        .select()
        .from(tasks)
        .where(eq(tasks.eventId, task.eventId));
      const current = all.find((t) => t.id === input.id);
      if (
        !current ||
        Boolean(current.deletedAt) !== (input.action === "restore")
      )
        throw Error("وضعیت تسک تغییر کرده است.");
      const edges = await tx
        .select()
        .from(links)
        .where(
          inArray(
            links.taskId,
            all.map((t) => t.id),
          ),
        );
      if (input.action === "plan") {
        const jobs = all.filter(
          (t) => !t.deletedAt && t.status !== "cancelled",
        );
        if (
          !jobs.some((j) => j.id === task.id) ||
          input.requires.some((id) => !jobs.some((j) => j.id === id))
        )
          throw Error("تسک نامعتبر است.");
        const added = [...new Set(input.requires)].map((requiresId) => ({
          taskId: task.id,
          requiresId,
        }));
        eventPlan(all, [
          ...edges.filter((e) => e.taskId !== task.id),
          ...added,
        ]);
        await tx.delete(links).where(eq(links.taskId, task.id));
        if (added.length) await tx.insert(links).values(added);
        await tx
          .update(tasks)
          .set({
            durationDays: input.durationDays,
            dueAt: input.dueAt,
            updatedAt: now,
          })
          .where(eq(tasks.id, task.id));
      } else {
        if (input.action === "remove") {
          const pending = await tx
            .select()
            .from(taskRequests)
            .where(
              and(
                eq(taskRequests.taskId, task.id),
                eq(taskRequests.status, "pending"),
              ),
            );
          if (
            pending.length ||
            all.some((t) => t.parentTaskId === task.id && !t.deletedAt) ||
            edges.some((e) => e.requiresId === task.id)
          )
            throw Error(
              "ابتدا درخواست باز، زیرتسک یا وابستگی را تعیین تکلیف کنید.",
            );

        } else if (
          current.parentTaskId &&
          all.find((t) => t.id === current.parentTaskId)?.deletedAt
        )
          throw Error("ابتدا تسک مادر را بازیابی کنید.");
        await tx
          .update(tasks)
          .set({
            deletedAt: input.action === "remove" ? now : null,
            updatedAt: now,
          })
          .where(eq(tasks.id, task.id));
      }
      await tx
        .insert(systemAudit)
        .values({
          id: crypto.randomUUID(),
          circleId: task.eventId,
          actorId: user.id,
          entityType: "task",
          entityId: task.id,
          action: "task." + input.action,
          createdAt: now,
          afterJson: JSON.stringify(input),
        });
    });
    return jsonOk({ ok: true });
  } catch (err) {
    return handleRouteError(err);
  }
}
