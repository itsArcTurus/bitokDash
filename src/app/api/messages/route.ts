import {
  getCurrentSystemUser,
  handleRouteError,
  jsonErr,
  jsonOk,
} from "@/lib/system-auth";
import { listConversationsForUser } from "@/lib/system-messages";

export async function GET() {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const res = await listConversationsForUser(user.id);
    return jsonOk(res);
  } catch (err) {
    return handleRouteError(err, "خطا در دریافت لیست گفتگوها.");
  }
}
