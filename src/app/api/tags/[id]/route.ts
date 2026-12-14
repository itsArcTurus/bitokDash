import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { tags } from "@/db/schema";
import { getAuthedContextWithPerms, jsonErr, jsonOk } from "@/lib/api-helpers";

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const ctx = await getAuthedContextWithPerms();
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);

  const { id } = await params;
  const [tag] = await db
    .select()
    .from(tags)
    .where(and(eq(tags.id, id), eq(tags.associationId, ctx.association.id)));

  if (!tag) return jsonErr("تگ یافت نشد.", 404);
  if (!ctx.permissions.canManageTags(tag.bitId)) {
    return jsonErr("عدم دسترسی به حذف این تگ.", 403);
  }

  await db.delete(tags).where(eq(tags.id, id));
  return jsonOk({ ok: true });
}
