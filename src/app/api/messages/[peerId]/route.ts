import { z } from "zod";
import {
  getCurrentSystemUser,
  handleRouteError,
  jsonErr,
  jsonOk,
} from "@/lib/system-auth";
import { getThreadWithPeer, sendDirectMessage } from "@/lib/system-messages";

const SendMessageSchema = z.object({
  content: z.string().trim().min(1).max(2000),
});

export async function GET(
  _req: Request,
  context: { params: Promise<{ peerId: string }> }
) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const { peerId } = await context.params;
    const res = await getThreadWithPeer(user.id, peerId);
    return jsonOk(res);
  } catch (err) {
    return handleRouteError(err, "خطا در دریافت پیام‌ها.");
  }
}

export async function POST(
  req: Request,
  context: { params: Promise<{ peerId: string }> }
) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const { peerId } = await context.params;
    const body = await req.json().catch(() => null);
    const parsed = SendMessageSchema.safeParse(body);
    if (!parsed.success) {
      return jsonErr("متن پیام نمی‌تواند خالی باشد.", 400);
    }

    const message = await sendDirectMessage({
      actorId: user.id,
      peerId,
      content: parsed.data.content,
    });

    return jsonOk({ message }, 201);
  } catch (err) {
    return handleRouteError(err, "خطا در ارسال پیام.");
  }
}
