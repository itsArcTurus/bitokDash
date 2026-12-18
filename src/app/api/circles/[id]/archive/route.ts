import {
  getCurrentSystemUser,
  handleRouteError,
  jsonErr,
  jsonOk,
} from "@/lib/system-auth";
import { archiveEvent } from "@/lib/system-structure";

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const { id } = await context.params;
    await archiveEvent({ actorId: user.id, circleId: id });
    return jsonOk({ ok: true, status: "archived" });
  } catch (err) {
    return handleRouteError(err, "خطا در آرشیو ایونت.");
  }
}
