import { z } from "zod";
import { DomainError, getCurrentSystemUser, jsonErr, jsonOk } from "@/lib/system-auth";
import { createInvite, listInvites, revokeInvite } from "@/lib/system-invites";

function inviteError(error: unknown) {
  if (error instanceof DomainError) return jsonErr(error.message, error.status);
  return jsonErr("عملیات دعوت‌نامه انجام نشد. دوباره تلاش کنید.", 500);
}

export async function GET() {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("ابتدا وارد شوید.", 401);
  try {
    return jsonOk({ invites: await listInvites(user.id) });
  } catch (error) {
    return inviteError(error);
  }
}

export async function POST(req: Request) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("ابتدا وارد شوید.", 401);
  if (!req.headers.get("content-type")?.startsWith("application/json")) {
    return jsonErr("درخواست نامعتبر است.", 415);
  }
  try {
    const response = jsonOk(await createInvite(user.id), 201);
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (error) {
    return inviteError(error);
  }
}

export async function DELETE(req: Request) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("ابتدا وارد شوید.", 401);
  const id = z.string().uuid().safeParse(new URL(req.url).searchParams.get("id"));
  if (!id.success) return jsonErr("شناسهٔ دعوت‌نامه معتبر نیست.");
  try {
    await revokeInvite(user.id, id.data);
    return jsonOk({ ok: true });
  } catch (error) {
    return inviteError(error);
  }
}
