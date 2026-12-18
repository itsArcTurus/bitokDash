import {
  getCurrentSystemUser,
  handleRouteError,
  jsonErr,
  jsonOk,
} from "@/lib/system-auth";
import { removeRoleMember } from "@/lib/system-structure";

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ roleId: string; userId: string }> }
) {
  const actor = await getCurrentSystemUser();
  if (!actor) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const { roleId, userId } = await context.params;
    await removeRoleMember({ actorId: actor.id, roleId, userId });
    return jsonOk({ ok: true });
  } catch (err) {
    return handleRouteError(err, "خطا در حذف عضو از نقش کاری.");
  }
}
