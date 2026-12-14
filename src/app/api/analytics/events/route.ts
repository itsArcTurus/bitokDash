import { eq } from "drizzle-orm";
import { db } from "@/db";
import { tags } from "@/db/schema";
import { getAuthedContextWithPerms, jsonErr, jsonOk } from "@/lib/api-helpers";
import { getHydratedTasks } from "@/lib/task-queries";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const ctx = await getAuthedContextWithPerms(searchParams.get("termId"));
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);

  const assocTags = await db
    .select()
    .from(tags)
    .where(eq(tags.associationId, ctx.association.id));

  const allTasks = await getHydratedTasks({
    associationId: ctx.association.id,
    termId: ctx.activeTerm?.id,
  });

  const events = assocTags.map((tag) => {
    const linked = allTasks.filter((t) => t.tags.some((tg) => tg.id === tag.id));
    const completed = linked.filter((t) => t.status === "completed").length;
    const blocked = linked.filter((t) => t.status === "blocked").length;
    const cancelled = linked.filter((t) => t.status === "cancelled").length;
    const open = linked.filter(
      (t) =>
        t.status === "in_progress" ||
        t.status === "pause_requested" ||
        t.status === "blocked"
    ).length;
    const denom = linked.length - cancelled;
    const bitNames = Array.from(new Set(linked.map((t) => t.bitName)));

    return {
      tagId: tag.id,
      name: tag.name,
      color: tag.color,
      isShared: tag.bitId === null,
      total: linked.length,
      completed,
      open,
      blocked,
      progress: denom <= 0 ? 0 : Math.round((completed / denom) * 100),
      bitNames,
    };
  });

  return jsonOk({ events });
}
