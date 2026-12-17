import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { tags } from "@/db/schema";
import { getAuthedContextWithPerms, jsonErr, jsonOk } from "@/lib/api-helpers";
import {
  buildArchifyWorkflowJson,
  computeEventCriticalPath,
  type CriticalPathEdgeInput,
} from "@/lib/critical-path";
import { getHydratedTasks } from "@/lib/task-queries";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { searchParams } = new URL(req.url);
  const ctx = await getAuthedContextWithPerms(searchParams.get("termId"));
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);

  const { id } = await params;
  const [tag] = await db
    .select()
    .from(tags)
    .where(and(eq(tags.id, id), eq(tags.associationId, ctx.association.id)));

  if (!tag) return jsonErr("رویداد یافت نشد.", 404);

  const allTasks = await getHydratedTasks({
    associationId: ctx.association.id,
    termId: ctx.activeTerm?.id,
  });

  const eventTasks = allTasks.filter(
    (t) =>
      t.tags.some((tg) => tg.id === id) &&
      ctx.permissions.canViewTask(t, ctx.user.id)
  );

  const edges: CriticalPathEdgeInput[] = [];
  for (const t of eventTasks) {
    for (const depId of t.dependsOnTaskIds) {
      edges.push({ fromTaskId: depId, toTaskId: t.id });
    }
  }

  const analysis = computeEventCriticalPath({
    event: {
      id: tag.id,
      name: tag.name,
      color: tag.color,
      description: tag.description,
      targetDate: tag.targetDate,
    },
    tasks: eventTasks.map((t) => ({
      ...t,
      isOverdue: t.relativeDeadline.isOverdue,
    })),
    edges,
  });

  return jsonOk({
    analysis,
    archifyWorkflow: buildArchifyWorkflowJson(analysis),
    availableTasks: eventTasks
      .filter((t) => t.status !== "cancelled" && t.status !== "completed")
      .map((t) => ({
        id: t.id,
        title: t.title,
        bitName: t.bitName,
        status: t.status,
      })),
  });
}
