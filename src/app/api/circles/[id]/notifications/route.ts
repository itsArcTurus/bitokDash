import { z } from "zod";
import {
  getCurrentSystemUser,
  handleRouteError,
  jsonErr,
  jsonOk,
} from "@/lib/system-auth";
import { sendCircleNotification } from "@/lib/system-notifications";

const CircleNotificationSchema = z.object({
  title: z.string().trim().min(1).max(160),
  body: z.string().trim().max(1500).optional().default(""),
  includeDescendants: z.boolean().optional().default(true),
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
    const parsed = CircleNotificationSchema.safeParse(body);
    if (!parsed.success) {
      return jsonErr("متن اعلان معتبر نیست.", 400);
    }

    const res = await sendCircleNotification({
      actorId: user.id,
      circleId: id,
      title: parsed.data.title,
      body: parsed.data.body,
      includeDescendants: parsed.data.includeDescendants,
    });

    return jsonOk(res, 201);
  } catch (err) {
    return handleRouteError(err, "خطا در ارسال اعلان.");
  }
}
