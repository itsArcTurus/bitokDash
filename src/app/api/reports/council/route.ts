import { eq } from "drizzle-orm";
import { db } from "@/db";
import { bits, tags } from "@/db/schema";
import { getAuthedContextWithPerms, jsonErr, jsonOk } from "@/lib/api-helpers";
import { formatJalali } from "@/lib/jalali";
import { getHydratedTasks } from "@/lib/task-queries";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const ctx = await getAuthedContextWithPerms(searchParams.get("termId"));
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);

  const rawTasks = await getHydratedTasks({
    associationId: ctx.association.id,
    termId: ctx.activeTerm?.id,
  });
  const allTasks = ctx.permissions.canViewAssociationOverview
    ? rawTasks
    : rawTasks.filter((t) => ctx.permissions.canViewTask(t, ctx.user.id));

  const assocBits = await db
    .select()
    .from(bits)
    .where(eq(bits.associationId, ctx.association.id));

  const assocTags = await db
    .select()
    .from(tags)
    .where(eq(tags.associationId, ctx.association.id));

  const completed = allTasks.filter((t) => t.status === "completed");
  const open = allTasks.filter(
    (t) =>
      t.status === "in_progress" ||
      t.status === "pause_requested" ||
      t.status === "blocked"
  );
  const blocked = allTasks.filter((t) => t.status === "blocked");
  const cancelled = allTasks.filter((t) => t.status === "cancelled");
  const overdue = open.filter((t) => t.relativeDeadline.isOverdue);

  const bitSummaries = assocBits.map((b) => {
    const bt = allTasks.filter((t) => t.bitId === b.id);
    const done = bt.filter((t) => t.status === "completed").length;
    const active = bt.filter(
      (t) =>
        t.status === "in_progress" ||
        t.status === "pause_requested" ||
        t.status === "blocked"
    ).length;
    const canc = bt.filter((t) => t.status === "cancelled").length;
    const denom = bt.length - canc;
    return {
      name: b.name,
      color: b.color,
      total: bt.length,
      completed: done,
      active,
      overdue: bt.filter((t) => t.relativeDeadline.isOverdue).length,
      progress: denom <= 0 ? 0 : Math.round((done / denom) * 100),
    };
  });

  const eventSummaries = assocTags
    .map((tg) => {
      const linked = allTasks.filter((t) => t.tags.some((x) => x.id === tg.id));
      const done = linked.filter((t) => t.status === "completed").length;
      return {
        name: tg.name,
        total: linked.length,
        completed: done,
        progress: linked.length === 0 ? 0 : Math.round((done / linked.length) * 100),
      };
    })
    .filter((e) => e.total > 0);

  return jsonOk({
    report: {
      associationName: ctx.association.name,
      termName: ctx.activeTerm?.name ?? "دوره جاری",
      generatedAtJalali: formatJalali(new Date(), "long"),
      summary: {
        total: allTasks.length,
        completed: completed.length,
        open: open.length,
        blocked: blocked.length,
        cancelled: cancelled.length,
        overdue: overdue.length,
      },
      bitSummaries,
      eventSummaries,
      highlights: completed.slice(0, 12).map((t) => ({
        title: t.title,
        bitName: t.bitName,
        completedAtJalali: formatJalali(t.completedAt, "short"),
      })),
      bottlenecks: blocked.map((t) => ({
        title: t.title,
        bitName: t.bitName,
        reason: t.blockReason || t.blockedByTaskTitle || "وابستگی داخلی",
      })),
    },
  });
}
