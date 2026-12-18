import {
  getCurrentSystemUser,
  handleRouteError,
  jsonErr,
  jsonOk,
} from "@/lib/system-auth";
import { completeEvent } from "@/lib/system-structure";

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const { id } = await context.params;
    await completeEvent({ actorId: user.id, circleId: id });
    return jsonOk({ ok: true, status: "completed" });
  } catch (err) {
    return handleRouteError(err, "خطا در تکمیل ایونت.");
  }
}
