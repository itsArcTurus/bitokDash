import { and, eq, isNull } from "drizzle-orm";
import { systemDb } from "@/db/system-db";
import { circleMemberships, circleRoles, circles, systemUsers } from "@/db/system-schema";
import { resolveCirclePermissions, type CircleNode } from "./system-rules";

export async function getCirclePermissions(actorId: string, circleId: string) {
  const [actor] = await systemDb.select({ id: systemUsers.id }).from(systemUsers).where(and(eq(systemUsers.id, actorId), eq(systemUsers.isActive, true)));
  if (!actor) return null;

  const [circle] = await systemDb.select().from(circles).where(eq(circles.id, circleId));
  if (!circle) return null;

  const ancestors: CircleNode[] = [];
  const seen = new Set([circle.id]);
  let parentId = circle.parentId;
  while (parentId) {
    if (seen.has(parentId)) throw new Error("چرخه در ساختار Circle وجود دارد.");
    seen.add(parentId);
    const [parent] = await systemDb.select().from(circles).where(eq(circles.id, parentId));
    if (!parent) throw new Error("زنجیرهٔ بالادستی Circle ناقص است.");
    ancestors.push(parent);
    parentId = parent.parentId;
  }

  const [memberships, mentoredRoles] = await Promise.all([
    systemDb.select({ circleId: circleMemberships.circleId }).from(circleMemberships).where(and(eq(circleMemberships.userId, actorId), isNull(circleMemberships.leftAt))),
    systemDb.select({ id: circleRoles.id }).from(circleRoles).where(and(eq(circleRoles.circleId, circleId), eq(circleRoles.mentorId, actorId))),
  ]);

  return resolveCirclePermissions({
    actorId,
    circle,
    ancestors,
    activeMembershipCircleIds: memberships.map((row) => row.circleId),
    mentoredRoleIds: mentoredRoles.map((row) => row.id),
  });
}
