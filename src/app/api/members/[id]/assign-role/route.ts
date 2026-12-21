import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { systemDb } from "@/db/system-db";
import { circleMemberships, circleRoles, circles, roleMembers, systemAudit, systemUsers } from "@/db/system-schema";
import { getCurrentSystemUser, handleRouteError, jsonErr, jsonOk } from "@/lib/system-auth";
import { getCirclePermissions } from "@/lib/system-permissions";
import { assertWritableCircle } from "@/lib/period";

const schema = z.object({ roleId: z.string().min(1), kind: z.enum(["mentor", "team"]) });

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getCurrentSystemUser();
  if (!actor) return jsonErr("احراز هویت نشده‌اید.", 401);
  try {
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return jsonErr("نقش انتخابی معتبر نیست.", 400);
    const { id: userId } = await context.params;
    const [target, role] = await Promise.all([
      systemDb.select().from(systemUsers).where(and(eq(systemUsers.id, userId), eq(systemUsers.isActive, true))).then((rows) => rows[0]),
      systemDb.select().from(circleRoles).where(eq(circleRoles.id, parsed.data.roleId)).then((rows) => rows[0]),
    ]);
    if (!target || !role) return jsonErr("عضو یا نقش یافت نشد.", 404);
    const permissions = await getCirclePermissions(actor.id, role.circleId);
    if (!permissions?.canManageCircle) return jsonErr("مجوز تغییر نقش در این دایره را ندارید.", 403);
    await assertWritableCircle(role.circleId);
    const [circle] = await systemDb.select().from(circles).where(eq(circles.id, role.circleId));
    if (!circle || circle.status !== "active" || circle.ownerId === target.id) return jsonErr("عضویت در این دایره قابل تغییر نیست.", 400);
    await systemDb.transaction(async (tx) => {
      const [membership] = await tx.select({ id: circleMemberships.id }).from(circleMemberships)
        .where(and(eq(circleMemberships.circleId, role.circleId), eq(circleMemberships.userId, userId), isNull(circleMemberships.leftAt)));
      if (!membership) await tx.insert(circleMemberships).values({ id: crypto.randomUUID(), circleId: role.circleId,
        userId, joinedAt: new Date().toISOString() });
      if (parsed.data.kind === "mentor") {
        await tx.update(circleRoles).set({ mentorId: userId }).where(eq(circleRoles.id, role.id));
      } else {
        const [existing] = await tx.select({ id: roleMembers.id }).from(roleMembers)
          .where(and(eq(roleMembers.roleId, role.id), eq(roleMembers.userId, userId), isNull(roleMembers.leftAt)));
        if (!existing) await tx.insert(roleMembers).values({ id: crypto.randomUUID(), roleId: role.id,
          userId, joinedAt: new Date().toISOString() });
      }
      await tx.insert(systemAudit).values({ id: crypto.randomUUID(), circleId: role.circleId, actorId: actor.id,
        entityType: "role", entityId: role.id, action: parsed.data.kind === "mentor" ? "role.mentor_assigned" : "role.member_added",
        afterJson: JSON.stringify({ userId }), createdAt: new Date().toISOString() });
    });
    return jsonOk({ ok: true });
  } catch (error) {
    return handleRouteError(error, "واگذاری نقش انجام نشد.");
  }
}
