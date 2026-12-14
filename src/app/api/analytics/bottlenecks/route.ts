import { getCategoryLabel } from "@/lib/constants";
import { getAuthedContextWithPerms, jsonErr, jsonOk } from "@/lib/api-helpers";
import { getHydratedTasks } from "@/lib/task-queries";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const ctx = await getAuthedContextWithPerms(searchParams.get("termId"));
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);

  const allTasks = await getHydratedTasks({
    associationId: ctx.association.id,
    termId: ctx.activeTerm?.id,
  });

  const reasonBuckets = new Map<
    string,
    { key: string; label: string; kind: "block" | "pause" | "cancel"; count: number }
  >();

  for (const t of allTasks) {
    if (t.status === "blocked") {
      const cat = t.blockCategory || "other";
      const key = `block:${cat}`;
      const cur = reasonBuckets.get(key) ?? {
        key,
        label: `توقف: ${getCategoryLabel("block", cat)}`,
        kind: "block" as const,
        count: 0,
      };
      cur.count++;
      reasonBuckets.set(key, cur);
    } else if (t.status === "pause_requested") {
      const cat = t.pauseCategory || "other";
      const key = `pause:${cat}`;
      const cur = reasonBuckets.get(key) ?? {
        key,
        label: `وقفه: ${getCategoryLabel("pause", cat)}`,
        kind: "pause" as const,
        count: 0,
      };
      cur.count++;
      reasonBuckets.set(key, cur);
    } else if (t.status === "cancelled") {
      const cat = t.cancelCategory || "other";
      const key = `cancel:${cat}`;
      const cur = reasonBuckets.get(key) ?? {
        key,
        label: `لغو: ${getCategoryLabel("cancel", cat)}`,
        kind: "cancel" as const,
        count: 0,
      };
      cur.count++;
      reasonBuckets.set(key, cur);
    }
  }

  const topBlockingTasks = allTasks
    .filter((t) => t.blockingDependentsCount > 0)
    .sort((a, b) => b.blockingDependentsCount - a.blockingDependentsCount)
    .slice(0, 6)
    .map((t) => ({
      id: t.id,
      title: t.title,
      bitName: t.bitName,
      bitColor: t.bitColor,
      status: t.status,
      dependentsCount: t.blockingDependentsCount,
      assigneeName: t.assigneeName,
    }));

  const blockedList = allTasks
    .filter((t) => t.status === "blocked" || t.status === "pause_requested")
    .slice(0, 10);

  return jsonOk({
    breakdown: Array.from(reasonBuckets.values()).sort(
      (a, b) => b.count - a.count
    ),
    topBlockingTasks,
    blockedList,
  });
}
