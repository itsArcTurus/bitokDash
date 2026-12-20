import {
  getCurrentSystemUser,
  handleRouteError,
  jsonErr,
  jsonOk,
} from "@/lib/system-auth";
import { getRolesOverviewForUser } from "@/lib/system-roles-overview";

export async function GET() {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const data = await getRolesOverviewForUser(user.id);
    return jsonOk(data);
  } catch (err) {
    return handleRouteError(err, "خطا در دریافت نقش‌های کاری و منتورها.");
  }
}
