import {
  getCurrentSystemUser,
  handleRouteError,
  jsonErr,
  jsonOk,
} from "@/lib/system-auth";
import { listTasksForUser } from "@/lib/system-tasks";

export async function GET(req: Request) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const { searchParams } = new URL(req.url);
    const eventId = searchParams.get("eventId") || undefined;
    const rawScope = searchParams.get("scope");
    const scope =
      rawScope === "mine" || rawScope === "managed" || rawScope === "all"
        ? rawScope
        : undefined;
    const status = searchParams.get("status") || undefined;

    const tasks = await listTasksForUser(user.id, { eventId, scope, status, termId:searchParams.get("termId") || undefined });
    return jsonOk({ tasks });
  } catch (err) {
    return handleRouteError(err, "خطا در دریافت لیست تسک‌ها.");
  }
}
