import { getVisibleCirclesForUser } from "@/lib/system-permissions";
import { systemDb } from "@/db/system-db";
import { systemNotifications } from "@/db/system-schema";
import { and,eq,isNull,count } from "drizzle-orm";
import {
  getCurrentSystemUser,
  jsonErr,
  jsonOk,
} from "@/lib/system-auth";
import { listNotificationsForUser } from "@/lib/system-notifications";

export async function GET(req: Request) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  const { searchParams } = new URL(req.url);
  const unreadOnly = searchParams.get("unread") === "1";
  const limitParam = Number(searchParams.get("limit") ?? "50");

  const notifications = await listNotificationsForUser(user.id, {
    unreadOnly,
    limit: Number.isFinite(limitParam) ? limitParam : 50,
  });

  const [entries,[unread]] = await Promise.all([getVisibleCirclesForUser(user.id),
    systemDb.select({n:count()}).from(systemNotifications).where(and(eq(systemNotifications.recipientId,user.id),isNull(systemNotifications.readAt)))]);
  const circles=new Map(entries.filter(e=>e.permissions.canView).map(e=>[e.circle.id,e.circle]));
  return jsonOk({ unreadCount:unread.n, notifications:notifications.map(n=>{
    const c=circles.get(n.circleId??"");
    const href=n.type==="meeting"?"/meetings":c?.kind==="bit"?"/bits/"+encodeURIComponent(c.slug||c.id):
      c && c.kind!=="association"?"/events/"+encodeURIComponent(c.id):"/";
    return {...n,isRead:!!n.readAt,href};
  }) });
}
