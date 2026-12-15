import { and, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { tags, taskDependencies, tasks } from "@/db/schema";
import {
  ensureActiveTermOrThrow,
  getAuthedContextWithPerms,
  jsonErr,
  jsonOk,
} from "@/lib/api-helpers";
import {
  buildArchifyWorkflowJson,
  computeEventCriticalPath,
  type CriticalPathEdgeInput,
  wouldCreateCycle,
} from "@/lib/critical-path";
import { getHydratedTasks } from "@/lib/task-queries";

const DependencyMutationSchema = z.object({
  taskId: z.string().min(1),
  dependsOnTaskId: z.string().min(1),
  action: z.enum(["add", "remove"]),
  termId: z.string().nullable().optional(),
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonErr("بدنه درخواست نامعتبر است.", 400);
  }

  const parsed = DependencyMutationSchema.safeParse(body);
  if (!parsed.success) {
    return jsonErr("ورودی تغییر وابستگی معتبر نیست.", 400);
  }

  const { taskId, dependsOnTaskId, action, termId } = parsed.data;
  const ctx = await getAuthedContextWithPerms(termId ?? null);
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);

  const { id } = await params;
  const [tag] = await db
    .select()
    .from(tags)
    .where(and(eq(tags.id, id), eq(tags.associationId, ctx.association.id)));

  if (!tag) return jsonErr("رویداد یافت نشد.", 404);

  if (taskId === dependsOnTaskId) {
    return jsonErr("تسک نمی‌تواند به خودش وابسته باشد.", 400);
  }

  const assocTasks = await db
    .select()
    .from(tasks)
    .where(
      and(
        eq(tasks.associationId, ctx.association.id),
        isNull(tasks.deletedAt)
      )
    );

  const dependentTask = assocTasks.find((t) => t.id === taskId);
  const prereqTask = assocTasks.find((t) => t.id === dependsOnTaskId);

  if (!dependentTask || !prereqTask) {
    return jsonErr("یکی از تسک‌های انتخاب‌شده در این انجمن یافت نشد.", 404);
  }

  const termGuard = await ensureActiveTermOrThrow(
    dependentTask.termId,
    ctx.association.id
  );
  if (!termGuard.ok) return jsonErr(termGuard.error, termGuard.status);

  if (!ctx.permissions.canEditTask(dependentTask, ctx.user.id)) {
    return jsonErr("عدم دسترسی به ویرایش وابستگی‌های این تسک.", 403);
  }

  const now = new Date().toISOString();

  if (action === "add") {
    const assocTaskIds = assocTasks.map((t) => t.id);
    const existingDeps =
      assocTaskIds.length > 0
        ? await db
            .select({
              taskId: taskDependencies.taskId,
              dependsOnTaskId: taskDependencies.dependsOnTaskId,
            })
            .from(taskDependencies)
            .where(inArray(taskDependencies.taskId, assocTaskIds))
        : [];

    const edges: CriticalPathEdgeInput[] = existingDeps.map((d) => ({
      fromTaskId: d.dependsOnTaskId,
      toTaskId: d.taskId,
    }));
    for (const t of assocTasks) {
      if (t.blockedByTaskId) {
        edges.push({ fromTaskId: t.blockedByTaskId, toTaskId: t.id });
      }
    }

    if (wouldCreateCycle(edges, dependsOnTaskId, taskId)) {
      return jsonErr("افزودن این پیش‌نیاز باعث ایجاد چرخه وابستگی می‌شود.", 400);
    }

    await db
      .insert(taskDependencies)
      .values({
        taskId,
        dependsOnTaskId,
        createdAt: now,
      })
      .onConflictDoNothing();
  } else {
    await db
      .delete(taskDependencies)
      .where(
        and(
          eq(taskDependencies.taskId, taskId),
          eq(taskDependencies.dependsOnTaskId, dependsOnTaskId)
        )
      );

    if (dependentTask.blockedByTaskId === dependsOnTaskId) {
      await db
        .update(tasks)
        .set({ blockedByTaskId: null, updatedAt: now })
        .where(eq(tasks.id, taskId));
    }
  }

  // Recompute updated critical path analysis
  const allTasks = await getHydratedTasks({
    associationId: ctx.association.id,
    termId: ctx.activeTerm?.id,
  });

  const eventTasks = allTasks.filter((t) => t.tags.some((tg) => tg.id === id));
  const eventEdges: CriticalPathEdgeInput[] = [];
  for (const t of eventTasks) {
    for (const depId of t.dependsOnTaskIds) {
      eventEdges.push({ fromTaskId: depId, toTaskId: t.id });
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
    edges: eventEdges,
  });

  return jsonOk({
    analysis,
    archifyWorkflow: buildArchifyWorkflowJson(analysis),
    availableTasks: eventTasks
      .filter((t) => t.status !== "cancelled")
      .map((t) => ({
        id: t.id,
        title: t.title,
        bitName: t.bitName,
        status: t.status,
      })),
  });
}
