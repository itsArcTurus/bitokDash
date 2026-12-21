import { z } from "zod";
import {
  getCurrentSystemUser,
  handleRouteError,
  jsonErr,
  jsonOk,
} from "@/lib/system-auth";
import { deleteEventPermanently, getCircleDetailForUser, updateCircle } from "@/lib/system-structure";

const UpdateCircleSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(1000).optional(),
  slug: z.string().trim().max(80).nullable().optional(),
});

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const { id } = await context.params;
    const detail = await getCircleDetailForUser(user.id, id);
    return jsonOk(detail);
  } catch (err) {
    return handleRouteError(err, "خطا در دریافت اطلاعات Circle.");
  }
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const { id } = await context.params;
    const body = await req.json().catch(() => null);
    const parsed = UpdateCircleSchema.safeParse(body);
    if (!parsed.success) {
      return jsonErr("مقادیر ویرایش معتبر نیست.", 400);
    }

    await updateCircle({
      actorId: user.id,
      circleId: id,
      ...parsed.data,
    });

    return jsonOk({ ok: true });
  } catch (err) {
    return handleRouteError(err, "خطا در ویرایش Circle.");
  }
}

export async function DELETE(_req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);
  try {
    const { id } = await context.params;
    await deleteEventPermanently({ actorId: user.id, circleId: id });
    return jsonOk({ ok: true });
  } catch (err) {
    return handleRouteError(err, "حذف ایونت انجام نشد.");
  }
}
