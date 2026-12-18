import { z } from "zod";
import {
  getCurrentSystemUser,
  handleRouteError,
  jsonErr,
  jsonOk,
} from "@/lib/system-auth";
import { replaceCircleOwner } from "@/lib/system-structure";

const ReplaceOwnerSchema = z.object({
  nextOwnerId: z.string().min(1),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const { id } = await context.params;
    const body = await req.json().catch(() => null);
    const parsed = ReplaceOwnerSchema.safeParse(body);
    if (!parsed.success) {
      return jsonErr("شناسهٔ Owner جدید الزامی است.", 400);
    }

    await replaceCircleOwner({
      actorId: user.id,
      circleId: id,
      nextOwnerId: parsed.data.nextOwnerId,
    });

    return jsonOk({ ok: true });
  } catch (err) {
    return handleRouteError(err, "خطا در تغییر Owner.");
  }
}
