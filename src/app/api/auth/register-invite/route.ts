import { z } from "zod";
import { createSystemSessionToken, DomainError, getCurrentSystemUser, jsonErr, jsonOk, setSystemSessionCookie } from "@/lib/system-auth";
import { previewInvite, redeemInvite } from "@/lib/system-invites";

const tokenSchema = z.string().regex(/^[a-zA-Z0-9_-]{43}$/);
const redemption = z.object({
  token: tokenSchema,
  account: z.object({
    fullName: z.string().trim().min(2).max(80),
    username: z.string().trim().min(2).max(40).regex(/^[a-zA-Z0-9_.-]+$/),
    password: z.string().min(8).refine(value => Buffer.byteLength(value, "utf8") <= 72),
  }).optional(),
});

function inviteError(error: unknown) {
  if (error instanceof DomainError) return jsonErr(error.message, error.status);
  return jsonErr("ثبت عضویت انجام نشد. دوباره تلاش کنید.", 500);
}

export async function GET(req: Request) {
  const token = tokenSchema.safeParse(new URL(req.url).searchParams.get("token"));
  if (!token.success) return jsonErr("لینک دعوت معتبر نیست.", 404);
  try {
    const invite = await previewInvite(token.data);
    const user = await getCurrentSystemUser();
    const response = jsonOk({ invite, currentUser: user ? { fullName: user.fullName } : null });
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (error) {
    return inviteError(error);
  }
}

export async function POST(req: Request) {
  if (!req.headers.get("content-type")?.startsWith("application/json")) {
    return jsonErr("درخواست نامعتبر است.", 415);
  }
  const input = redemption.safeParse(await req.json().catch(() => null));
  if (!input.success) return jsonErr("لینک، نام یا رمز عبور معتبر نیست.");
  try {
    const actor = await getCurrentSystemUser();
    const user = await redeemInvite(input.data.token, actor?.id ?? null, input.data.account);
    if (!actor) {
      await setSystemSessionCookie(await createSystemSessionToken({ userId: user.id, username: user.username }));
    }
    return jsonOk({ alreadyMember: user.alreadyMember }, user.alreadyMember ? 200 : 201);
  } catch (error) {
    return inviteError(error);
  }
}
