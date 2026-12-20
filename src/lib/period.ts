import { eq, and, inArray } from "drizzle-orm";
import { systemDb } from "@/db/system-db";
import { circles, systemTerms, taskRequests } from "@/db/system-schema";

export type Tx = Parameters<Parameters<typeof systemDb.transaction>[0]>[0];
export async function assertWritableCircle(id: string, allowCompleted = false, db: Tx | typeof systemDb = systemDb) {
  const [row] = await db.select({ status: circles.status, termId: circles.termId, active: systemTerms.isActive })
    .from(circles).leftJoin(systemTerms,eq(systemTerms.id,circles.termId)).where(eq(circles.id,id));
  if (!row || (row.termId && !row.active) || (row.status !== "active" && !(allowCompleted && row.status === "completed")))
    throw Error("تغییر در دوره یا دایره بسته مجاز نیست.");
}

export async function closePending(tx: Tx, ids: string[], now: string) {
  if (!ids.length) return;
  await tx.update(taskRequests).set({status:"rejected", resolvedAt:now,
    decisionNote:"بسته‌شدن خودکار به دلیل پایان فعالیت یا تغییر مسئول"})
    .where(and(inArray(taskRequests.taskId,ids),eq(taskRequests.status,"pending")));
}

// Standalone tasks predate term IDs. Use non-overlapping start-inclusive intervals.
export function withinPeriod(created: string, period: typeof systemTerms.$inferSelect | undefined) {
  return !!period && created >= period.startDate && (!period.endDate || created < period.endDate);
}
export async function standaloneWritable(created?: string) {
  const periods = await systemDb.select().from(systemTerms);
  if (periods.length && !periods.some(p => p.isActive && (!created || withinPeriod(created,p))))
    throw Error("تغییر تسک در دوره بسته مجاز نیست.");
}
