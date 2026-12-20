import { replacementMembers } from "@/lib/system-tasks";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { systemDb } from "@/db/system-db";
import {
  eventTasks,
  systemUsers,
  taskAssignments,
  taskRequests,
} from "@/db/system-schema";
import {
  getCurrentSystemUser,
  handleRouteError,
  jsonErr,
  jsonOk,
} from "@/lib/system-auth";
import { getCirclePermissions } from "@/lib/system-permissions";
import { updateEventTask } from "@/lib/system-tasks";

const UpdateTaskSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  description: z.string().trim().max(2000).optional(),
  dueAt: z.string().nullable().optional(),
  roleId: z.string().min(1).nullable().optional(),
});

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const { id } = await context.params;
    const [task] = await systemDb
      .select()
      .from(eventTasks)
      .where(eq(eventTasks.id, id));
    if (!task) return jsonErr("تسک یافت نشد.", 404);

    const perms = await getCirclePermissions(user.id, task.eventId);
    const manages=perms?.canManageCircle||!!(task.roleId&&perms?.canManageRole(task.roleId));
    if (task.deletedAt || !perms?.canView || (!manages && task.assigneeId !== user.id)) {
      return jsonErr("دسترسی به این تسک ندارید.", 403);
    }

    const [subtasks, assignments, requests, usersRows] = await Promise.all([
      systemDb
        .select()
        .from(eventTasks)
        .where(eq(eventTasks.parentTaskId, task.id)),
      systemDb
        .select()
        .from(taskAssignments)
        .where(eq(taskAssignments.taskId, task.id))
        .orderBy(desc(taskAssignments.assignedAt)),
      systemDb
        .select()
        .from(taskRequests)
        .where(eq(taskRequests.taskId, task.id))
        .orderBy(desc(taskRequests.createdAt)),
      systemDb
        .select({ id: systemUsers.id, fullName: systemUsers.fullName })
        .from(systemUsers),
    ]);

    const userMap = new Map(usersRows.map((u) => [u.id, u.fullName]));

    return jsonOk({
      candidates: manages ? await replacementMembers({...task, assigneeId:null}) : [],
      task: {
        ...task,
        assigneeName: task.assigneeId ? userMap.get(task.assigneeId) ?? null : null,
      },
      subtasks: subtasks.filter(t=>!t.deletedAt&&(perms.canManageCircle||t.assigneeId===user.id||(t.roleId&&perms.canManageRole(t.roleId)))).map((st) => ({
        ...st,
        assigneeName: st.assigneeId ? userMap.get(st.assigneeId) ?? null : null,
      })),
      assignments: (manages?assignments:[]).map((a) => ({
        ...a,
        assigneeName: userMap.get(a.assigneeId) ?? "",
        assignedByName: userMap.get(a.assignedById) ?? "",
      })),
      requests: requests.filter(r=>manages||r.requesterId===user.id).map((r) => ({
        ...r,
        requesterName: userMap.get(r.requesterId) ?? "",
        reviewerName: userMap.get(r.reviewerId) ?? "",
      })),
    });
  } catch (err) {
    return handleRouteError(err, "خطا در دریافت اطلاعات تسک.");
  }
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const { id } = await context.params;
    const body = await req.json().catch(() => null);
    const parsed = UpdateTaskSchema.safeParse(body);
    if (!parsed.success) {
      return jsonErr("مقادیر ویرایش تسک معتبر نیست.", 400);
    }

    await updateEventTask({
      actorId: user.id,
      taskId: id,
      ...parsed.data,
    });

    return jsonOk({ ok: true });
  } catch (err) {
    return handleRouteError(err, "خطا در ویرایش تسک.");
  }
}
