import { getCurrentSystemUser, handleRouteError, jsonErr, jsonOk } from "@/lib/system-auth";
import { createTelegramLink, disconnectTelegram, telegramStatus } from "@/lib/telegram/connections";
export async function GET() {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("ابتدا وارد حساب شوید.", 401);
  try { return jsonOk(await telegramStatus(user.id)); } catch (error) { return handleRouteError(error, "دریافت وضعیت تلگرام انجام نشد."); }
}
export async function POST() {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("ابتدا وارد حساب شوید.", 401);
  try { return jsonOk(await createTelegramLink(user.id)); } catch (error) { return handleRouteError(error, "ساخت لینک تلگرام انجام نشد."); }
}
export async function DELETE() {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("ابتدا وارد حساب شوید.", 401);
  try { await disconnectTelegram(user.id); return jsonOk({ connected: false }); } catch (error) { return handleRouteError(error, "قطع اتصال تلگرام انجام نشد."); }
}
