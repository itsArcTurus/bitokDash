import {
  getCurrentSystemUser,
  handleRouteError,
  jsonErr,
  jsonOk,
} from "@/lib/system-auth";
import { getDashboardDrilldownTasks } from "@/lib/system-dashboard";

export async function GET(req: Request) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const sp = new URL(req.url).searchParams;
    const kind = sp.get("kind") ?? "open";
    const value = sp.get("value");
    const termId = sp.get("termId");

    const tasks = await getDashboardDrilldownTasks(user.id, {
      kind,
      value,
      termId,
    });
    return jsonOk({ tasks });
  } catch (err) {
    return handleRouteError(err, "خطا در دریافت فهرست جزئیات.");
  }
}
