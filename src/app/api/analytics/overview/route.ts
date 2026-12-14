import { eq } from "drizzle-orm";
import { db } from "@/db";
import { bits } from "@/db/schema";
import { getAuthedContextWithPerms, jsonErr, jsonOk } from "@/lib/api-helpers";
import { formatJalali, toPersianDigits } from "@/lib/jalali";
import { getHydratedTasks } from "@/lib/task-queries";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const ctx = await getAuthedContextWithPerms(searchParams.get("termId"));
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);

  const allTasks = await getHydratedTasks({
    associationId: ctx.association.id,
    termId: ctx.activeTerm?.id,
  });

  const assocBits = await db
    .select()
    .from(bits)
    .where(eq(bits.associationId, ctx.association.id));

  const openTasks = allTasks.filter(
    (t) =>
      t.status === "in_progress" ||
      t.status === "pause_requested" ||
      t.status === "blocked"
  );
  const completedTasks = allTasks.filter((t) => t.status === "completed");
  const cancelledTasks = allTasks.filter((t) => t.status === "cancelled");
  const overdueTasks = openTasks.filter((t) => t.relativeDeadline.isOverdue);
  const pauseRequests = allTasks.filter((t) => t.status === "pause_requested");
  const blockedTasks = allTasks.filter((t) => t.status === "blocked");
  const clearedBlockers = blockedTasks.filter((t) => t.blockingCleared);

  const nonCancelledTotal = allTasks.length - cancelledTasks.length;
  const completionRate =
    nonCancelledTotal <= 0
      ? 0
      : Math.round((completedTasks.length / nonCancelledTotal) * 100);

  // Bit Health summary (public operational transparency)
  const bitHealth = assocBits.map((b) => {
    const bt = allTasks.filter((t) => t.bitId === b.id);
    const bDone = bt.filter((t) => t.status === "completed").length;
    const bCancel = bt.filter((t) => t.status === "cancelled").length;
    const bOpen = bt.filter(
      (t) =>
        t.status === "in_progress" ||
        t.status === "pause_requested" ||
        t.status === "blocked"
    );
    const bOverdue = bOpen.filter((t) => t.relativeDeadline.isOverdue).length;
    const bBlocked = bt.filter((t) => t.status === "blocked").length;
    const denom = bt.length - bCancel;
    return {
      bitId: b.id,
      name: b.name,
      slug: b.slug,
      color: b.color,
      total: bt.length,
      open: bOpen.length,
      completed: bDone,
      overdue: bOverdue,
      blocked: bBlocked,
      progress: denom <= 0 ? 0 : Math.round((bDone / denom) * 100),
    };
  });

  // 6-Week Velocity (Created vs Completed by week)
  const now = new Date();
  const velocity: Array<{
    weekLabel: string;
    created: number;
    completed: number;
  }> = [];

  for (let w = 5; w >= 0; w--) {
    const weekEnd = new Date(now);
    weekEnd.setHours(23, 59, 59, 999);
    weekEnd.setDate(now.getDate() - w * 7);
    const weekStart = new Date(weekEnd);
    weekStart.setDate(weekEnd.getDate() - 6);
    weekStart.setHours(0, 0, 0, 0);

    const createdCount = allTasks.filter((t) => {
      const d = new Date(t.createdAt);
      return d >= weekStart && d <= weekEnd;
    }).length;

    const completedCount = completedTasks.filter((t) => {
      if (!t.completedAt) return false;
      const d = new Date(t.completedAt);
      return d >= weekStart && d <= weekEnd;
    }).length;

    velocity.push({
      weekLabel:
        w === 0
          ? "این هفته"
          : `${formatJalali(weekStart, "short")}`,
      created: createdCount,
      completed: completedCount,
    });
  }

  // Frontstage Action Radar (sorted by urgency)
  const radarTasks = [
    ...clearedBlockers,
    ...pauseRequests,
    ...overdueTasks.filter((t) => t.status !== "pause_requested"),
  ]
    .filter((t, idx, arr) => arr.findIndex((x) => x.id === t.id) === idx)
    .slice(0, 8);

  return jsonOk({
    kpis: {
      total: allTasks.length,
      open: openTasks.length,
      completed: completedTasks.length,
      overdue: overdueTasks.length,
      attentionNeeded: pauseRequests.length + blockedTasks.length,
      pauseRequested: pauseRequests.length,
      blocked: blockedTasks.length,
      completionRate,
      completionRateLabel: `${toPersianDigits(completionRate)}٪`,
    },
    bitHealth,
    velocity,
    actionRadar: radarTasks,
  });
}
