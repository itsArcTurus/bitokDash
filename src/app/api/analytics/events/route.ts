import {
  getCurrentSystemUser,
  handleRouteError,
  jsonErr,
  jsonOk,
} from "@/lib/system-auth";
import { getDashboardDataForUser } from "@/lib/system-dashboard";

export async function GET(req: Request) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const termId = new URL(req.url).searchParams.get("termId");
    const data = await getDashboardDataForUser(user.id, { termId });
    return jsonOk({
      events: data.events,
      dashboard: data.events,
    });
  } catch (err) {
    return handleRouteError(err, "خطا در دریافت وضعیت رویدادها.");
  }
}
