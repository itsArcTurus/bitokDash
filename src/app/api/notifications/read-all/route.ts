import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { notifications } from "@/db/schema";
import { getAuthedContextWithPerms, jsonErr, jsonOk } from "@/lib/api-helpers";

export async function POST() {
  const ctx = await getAuthedContextWithPerms();
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);

  await db
    .update(notifications)
    .set({ isRead: true })
    .where(
      and(
        eq(notifications.associationId, ctx.association.id),
        eq(notifications.userId, ctx.user.id)
      )
    );

  return jsonOk({ ok: true });
}
