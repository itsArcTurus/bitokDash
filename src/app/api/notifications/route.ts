import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { notifications } from "@/db/schema";
import { getAuthedContextWithPerms, jsonErr, jsonOk } from "@/lib/api-helpers";

export async function GET() {
  const ctx = await getAuthedContextWithPerms();
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);

  const items = await db
    .select()
    .from(notifications)
    .where(
      and(
        eq(notifications.associationId, ctx.association.id),
        eq(notifications.userId, ctx.user.id)
      )
    )
    .orderBy(desc(notifications.createdAt))
    .limit(40);

  return jsonOk({
    notifications: items,
    unreadCount: items.filter((i) => !i.isRead).length,
  });
}
