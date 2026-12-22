import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { consumeTelegramLink } from "@/lib/telegram/connections";
import { handleRouteError, jsonErr, jsonOk } from "@/lib/system-auth";

const Input = z.object({
  token: z.string().regex(/^[a-zA-Z0-9_-]{32}$/),
  chatId: z.string().regex(/^[1-9][0-9]{0,18}$/),
  userId: z.string().regex(/^[1-9][0-9]{0,18}$/),
});
export async function POST(request: Request) {
  const expected = process.env.BITOK_TELEGRAM_BRIDGE_SECRET ?? "";
  if (expected.length < 32) return jsonErr("اتصال سرویس بات تنظیم نشده است.", 503);
  const supplied = request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  const left = Buffer.from(expected), right = Buffer.from(supplied);
  if (left.length !== right.length || !timingSafeEqual(left, right)) return jsonErr("دسترسی نامعتبر است.", 401);
  const input = Input.safeParse(await request.json().catch(() => null));
  if (!input.success || input.data.chatId !== input.data.userId) return jsonErr("اطلاعات حساب تلگرام معتبر نیست.", 400);
  try {
    if (!await consumeTelegramLink(input.data.token, input.data.chatId)) return jsonErr("لینک منقضی یا مصرف شده است.", 410);
    return jsonOk({ connected: true });
  } catch (error) { return handleRouteError(error, "اتصال حساب تلگرام انجام نشد."); }
}
