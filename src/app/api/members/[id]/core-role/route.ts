import { eq } from "drizzle-orm";
import { z } from "zod";
import { systemDb } from "@/db/system-db";
import { systemAudit, systemUsers } from "@/db/system-schema";
import { getCurrentSystemUser, handleRouteError, jsonErr, jsonOk } from "@/lib/system-auth";
import { getAssociationRoot } from "@/lib/system-permissions";

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getCurrentSystemUser();
  if (!actor) return jsonErr("احراز هویت نشده‌اید.", 401);
  try {
    const root = await getAssociationRoot();
    if (!root || root.ownerId !== actor.id) return jsonErr("فقط دبیر می‌تواند عضویت حلقهٔ اصلی را تغییر دهد.", 403);
    const { id } = await context.params;
    const parsed = z.object({ isCoreMember: z.boolean() }).safeParse(await req.json().catch(() => null));
    if (!parsed.success) return jsonErr("مقدار نقش معتبر نیست.", 400);
    const [target] = await systemDb.select().from(systemUsers).where(eq(systemUsers.id, id));
    if (!target?.isActive || target.id === actor.id) return jsonErr("عضو معتبر یافت نشد.", 404);
    await systemDb.transaction(async (tx) => {
      await tx.update(systemUsers).set({ isCoreMember: parsed.data.isCoreMember }).where(eq(systemUsers.id, id));
      await tx.insert(systemAudit).values({ id: crypto.randomUUID(), circleId: root.id, actorId: actor.id,
        entityType: "user", entityId: id, action: "member.core_role_changed",
        beforeJson: JSON.stringify({ isCoreMember: target.isCoreMember }),
        afterJson: JSON.stringify(parsed.data), createdAt: new Date().toISOString() });
    });
    return jsonOk({ ok: true });
  } catch (error) {
    return handleRouteError(error, "تغییر عضویت حلقهٔ اصلی انجام نشد.");
  }
}
