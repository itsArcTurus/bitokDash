import { and, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { tasks } from "@/db/schema";
import { getAuthedContextWithPerms, jsonErr, jsonOk } from "@/lib/api-helpers";
import { logAudit } from "@/lib/audit";

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const ctx = await getAuthedContextWithPerms();
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);

  const { id } = await params;
  const [deleted] = await db
    .select()
    .from(tasks)
    .where(
      and(
        eq(tasks.id, id),
        eq(tasks.associationId, ctx.association.id),
        isNotNull(tasks.deletedAt)
      )
    );
  if (!deleted) return jsonErr("تسک حذف‌شده یافت نشد.", 404);

  if (!ctx.permissions.canRestoreTask(deleted.bitId)) {
    return jsonErr("عدم دسترسی به بازیابی این تسک.", 403);
  }

  const now = new Date().toISOString();
  await db
    .update(tasks)
    .set({ deletedAt: null, deletedById: null, updatedAt: now })
    .where(eq(tasks.id, id));

  await logAudit({
    associationId: ctx.association.id,
    actorId: ctx.user.id,
    entityType: "task",
    entityId: id,
    action: "task.restored",
    metadata: { title: deleted.title },
  });

  return jsonOk({ ok: true });
}
