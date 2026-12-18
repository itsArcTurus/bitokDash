import { z } from "zod";
import {
  getCurrentSystemUser,
  handleRouteError,
  jsonErr,
  jsonOk,
} from "@/lib/system-auth";
import { updateCircleRole } from "@/lib/system-structure";

const UpdateRoleSchema = z.object({
  title: z.string().trim().min(1).max(100).optional(),
  description: z.string().trim().max(500).optional(),
  mentorId: z.string().min(1).nullable().optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ roleId: string }> }
) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const { roleId } = await context.params;
    const body = await req.json().catch(() => null);
    const parsed = UpdateRoleSchema.safeParse(body);
    if (!parsed.success) {
      return jsonErr("مقادیر نقش کاری معتبر نیست.", 400);
    }

    await updateCircleRole({
      actorId: user.id,
      roleId,
      ...parsed.data,
    });

    return jsonOk({ ok: true });
  } catch (err) {
    return handleRouteError(err, "خطا در ویرایش نقش کاری.");
  }
}
