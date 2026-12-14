import { isUserMemberOfAssociation, getCurrentUser, setActiveAssociationCookie } from "@/lib/auth";
import { jsonErr, jsonOk } from "@/lib/api-helpers";

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  const { id } = await params;
  const member = await isUserMemberOfAssociation(user.id, id);
  if (!member) return jsonErr("شما عضو این انجمن نیستید.", 403);

  await setActiveAssociationCookie(id);
  return jsonOk({ ok: true, associationId: id });
}
