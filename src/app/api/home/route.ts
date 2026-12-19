import { getCurrentSystemUser, jsonErr, jsonOk } from "@/lib/system-auth";
import { getAssociationRoot } from "@/lib/system-permissions";
import { getDemoHomePayload } from "@/lib/legacy-demo-data";

export async function GET() {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);
  const root = await getAssociationRoot().catch(() => null);
  const isSecretary = Boolean(root && root.ownerId === user.id);
  return jsonOk(getDemoHomePayload(user.id, isSecretary));
}
