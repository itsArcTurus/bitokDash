import { and, eq, isNull, sql } from "drizzle-orm";
import { systemDb } from "@/db/system-db";
import { eventTasks, circles, taskRequests } from "@/db/system-schema";
import { getCurrentSystemUser, jsonOk, jsonErr } from "@/lib/system-auth";

export async function GET(req: Request) {
  const actor = await getCurrentSystemUser();
  if (!actor) return jsonErr("وارد شوید", 401);
  const [head] = await systemDb
    .select({ id: circles.id })
    .from(circles)
    .where(
      and(
        eq(circles.kind, "bit"),
        eq(circles.ownerId, actor.id),
        eq(circles.status, "active"),
      ),
    )
    .limit(1);
  if (!head) return jsonErr("دسترسی ندارید", 403);
  const term = new URL(req.url).searchParams.get("term");
  const summaries = await systemDb
    .select({
      bitId: circles.parentId,
      active: sql<number>`count(distinct case when ${eventTasks.status}='in_progress' then ${eventTasks.id} end)`,
      vacant: sql<number>`count(distinct case when ${eventTasks.status}='unassigned' then ${eventTasks.id} end)`,
      pending: sql<number>`count(${taskRequests.id})`,
    })
    .from(circles)
    .innerJoin(eventTasks, eq(circles.id, eventTasks.eventId))
    .leftJoin(
      taskRequests,
      and(
        eq(taskRequests.taskId, eventTasks.id),
        eq(taskRequests.status, "pending"),
      ),
    )
    .where(
      and(
        eq(circles.kind, "event"),
        isNull(eventTasks.deletedAt),
        term && term !== "legacy"
          ? eq(circles.termId, term)
          : isNull(circles.termId),
      ),
    )
    .groupBy(circles.parentId);
  return jsonOk({ summaries });
}
