import { getAuthedContextWithPerms, jsonErr, jsonOk } from "@/lib/api-helpers";
import { formatJalali, toLocalDateKey } from "@/lib/jalali";
import { getHydratedTasks } from "@/lib/task-queries";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const ctx = await getAuthedContextWithPerms(searchParams.get("termId"));
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);

  const allTasks = await getHydratedTasks({
    associationId: ctx.association.id,
    termId: ctx.activeTerm?.id,
  });

  const daysMap = new Map<
    string,
    { dateKey: string; jalaliLabel: string; created: number; completed: number; total: number }
  >();

  const now = new Date();
  for (let i = 55; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const key = toLocalDateKey(d);
    daysMap.set(key, {
      dateKey: key,
      jalaliLabel: formatJalali(d, "short"),
      created: 0,
      completed: 0,
      total: 0,
    });
  }

  for (const t of allTasks) {
    const cKey = toLocalDateKey(t.createdAt);
    const cEntry = daysMap.get(cKey);
    if (cEntry) {
      cEntry.created++;
      cEntry.total++;
    }
    if (t.completedAt) {
      const dKey = toLocalDateKey(t.completedAt);
      const dEntry = daysMap.get(dKey);
      if (dEntry) {
        dEntry.completed++;
        dEntry.total++;
      }
    }
  }

  return jsonOk({ days: Array.from(daysMap.values()) });
}
