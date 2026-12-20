import { inArray } from "drizzle-orm";
import { systemDb } from "@/db/system-db";
import { prerequisites } from "@/db/system-schema";
import {
  getCurrentSystemUser,
  handleRouteError,
  jsonErr,
  jsonOk,
} from "@/lib/system-auth";
import {
  buildArchifyWorkflowJson,
  computeEventCriticalPath,
  type CriticalPathTaskInput,
} from "@/lib/critical-path";
import { getCircleChain, getCirclePermissions, getVisibleCirclesForUser } from "@/lib/system-permissions";
import { listTasksForUser } from "@/lib/system-tasks";

const BIT_COLORS: Record<string, string> = {
  bitmedia: "#EC4899",
  bitchallenge: "#254EDB",
  bitlearn: "#0D9488",
  bitroad: "#D97706",
  bitalk: "#7C3AED",
  zerobit: "#475569",
};

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const { id } = await context.params;
    const [perms, chain] = await Promise.all([
      getCirclePermissions(user.id, id),
      getCircleChain(id),
    ]);
    if (!chain || !perms) return jsonErr("رویداد یافت نشد.", 404);
    const scope = (await getVisibleCirclesForUser(user.id)).find(e=>e.circle.id===id);
    if (!perms.canView || (!perms.canManageCircle && !(scope?.isMember && scope.mentoredRoleIds.length))) {
      return jsonErr("مجوز مشاهده مسیر بحرانی این رویداد را ندارید.", 403);
    }

    const parentBit = chain.ancestors.find((a) => a.kind === "bit");
    const bitName = parentBit?.title ?? chain.circle.title;
    const bitColor =
      BIT_COLORS[(parentBit?.slug ?? "").toLowerCase()] ?? "#254EDB";

    const visibleTasks = (await listTasksForUser(user.id, { eventId: id })).filter(
      (t) => t.status !== "cancelled"
    );
    const taskIdSet = new Set(visibleTasks.map((t) => t.id));
    const taskIds = visibleTasks.map((t) => t.id);

    const rawEdges =
      taskIds.length > 0
        ? await systemDb
            .select()
            .from(prerequisites)
            .where(inArray(prerequisites.taskId, taskIdSet.size ? taskIds : [""]))
        : [];

    const now = new Date();
    const nowMs = now.getTime();
    const cpTasks: CriticalPathTaskInput[] = visibleTasks.map((t) => ({
      id: t.id,
      title: t.title,
      bitId: parentBit?.id ?? chain.circle.id,
      bitName,
      bitColor,
      status:
        t.status === "paused"
          ? "blocked"
          : t.status === "unassigned"
            ? "in_progress"
            : t.status,
      priority: "normal",
      assigneeName: t.assigneeName,
      durationDays: rawEdges.some(e=>!taskIdSet.has(e.requiresId)) ? null : t.durationDays,
      deadline: t.dueAt,
      createdAt: t.createdAt,
      isOverdue: Boolean(
        t.dueAt && t.status !== "completed" && new Date(t.dueAt).getTime() < nowMs
      ),
    }));

    const edges = rawEdges
      .filter((e) => taskIdSet.has(e.requiresId))
      .map((e) => ({ fromTaskId: e.requiresId, toTaskId: e.taskId }));

    const analysis = computeEventCriticalPath({
      event: {
        id: chain.circle.id,
        name: chain.circle.title,
        color: bitColor,
        description: chain.circle.description,
        targetDate: null,
      },
      tasks: cpTasks,
      edges,
      now,
    });

    return jsonOk({
      analysis,
      archifyWorkflow: buildArchifyWorkflowJson(analysis),
      availableTasks: cpTasks.map((t) => ({
        id: t.id,
        title: t.title,
        bitName: t.bitName,
        status: t.status,
      })),
    });
  } catch (err) {
    return handleRouteError(err, "خطا در محاسبه مسیر بحرانی.");
  }
}
