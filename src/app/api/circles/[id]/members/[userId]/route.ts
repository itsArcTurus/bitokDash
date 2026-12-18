import { z } from "zod";
import {
  getCurrentSystemUser,
  handleRouteError,
  jsonErr,
  jsonOk,
} from "@/lib/system-auth";
import { removeCircleMember } from "@/lib/system-structure";

const RemoveMemberBodySchema = z
  .object({
    replacementOwnerId: z.string().min(1).optional(),
  })
  .optional();

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string; userId: string }> }
) {
  const actor = await getCurrentSystemUser();
  if (!actor) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const { id, userId } = await context.params;
    const { searchParams } = new URL(req.url);
    const queryReplacement = searchParams.get("replacementOwnerId") || undefined;

    let bodyReplacement: string | undefined;
    try {
      const text = await req.text();
      if (text.trim()) {
        const parsed = RemoveMemberBodySchema.safeParse(JSON.parse(text));
        if (parsed.success) {
          bodyReplacement = parsed.data?.replacementOwnerId;
        }
      }
    } catch {
      // ignore empty/non-json delete body
    }

    const res = await removeCircleMember({
      actorId: actor.id,
      circleId: id,
      userId,
      replacementOwnerId: bodyReplacement ?? queryReplacement,
    });

    return jsonOk({ ok: true, ...res });
  } catch (err) {
    return handleRouteError(err, "خطا در ثبت خروج عضو.");
  }
}
