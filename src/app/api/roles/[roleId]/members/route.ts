import { z } from "zod";
import {
  getCurrentSystemUser,
  handleRouteError,
  jsonErr,
  jsonOk,
} from "@/lib/system-auth";
import { addRoleMember } from "@/lib/system-structure";

const AddRoleMemberSchema = z.object({
  userId: z.string().min(1),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ roleId: string }> }
) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const { roleId } = await context.params;
    const body = await req.json().catch(() => null);
    const parsed = AddRoleMemberSchema.safeParse(body);
    if (!parsed.success) {
      return jsonErr("شناسهٔ کاربر الزامی است.", 400);
    }

    await addRoleMember({
      actorId: user.id,
      roleId,
      userId: parsed.data.userId,
    });

    return jsonOk({ ok: true }, 201);
  } catch (err) {
    return handleRouteError(err, "خطا در افزودن عضو به نقش کاری.");
  }
}
