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

  return jsonOk({ notifications });
}
