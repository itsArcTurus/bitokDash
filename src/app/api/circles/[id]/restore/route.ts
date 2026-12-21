import { getCurrentSystemUser, handleRouteError, jsonErr, jsonOk } from "@/lib/system-auth";
import { restoreEvent } from "@/lib/system-structure";

export async function POST(_req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);
  try {
    const { id } = await context.params;
    await restoreEvent({ actorId: user.id, circleId: id });
    return jsonOk({ ok: true });
  } catch (err) {
    return handleRouteError(err, "بازگردانی ایونت انجام نشد.");
  }
}
