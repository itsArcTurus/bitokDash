import { and, eq, inArray, isNull } from "drizzle-orm";
import { systemDb } from "@/db/system-db";
import { circleMemberships, circleRoles, circles, systemUsers } from "@/db/system-schema";
import { isAncestorOwner, ownerTitle, resolveCirclePermissions, type CircleNode } from "./system-rules";

export type CircleRecord = typeof circles.$inferSelect;

export async function getCircleChain(circleId: string): Promise<{ circle: CircleRecord; ancestors: CircleRecord[] } | null> {
  const [circle] = await systemDb.select().from(circles).where(eq(circles.id, circleId));
  if (!circle) return null;

  const ancestors: CircleRecord[] = [];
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

  return { circle, ancestors };
}

export async function getCirclePermissions(actorId: string, circleId: string) {
  const [actor] = await systemDb
    .select({ id: systemUsers.id })
    .from(systemUsers)
    .where(and(eq(systemUsers.id, actorId), eq(systemUsers.isActive, true)));
  if (!actor) return null;

  const chain = await getCircleChain(circleId);
  if (!chain) return null;

  const [memberships, mentoredRoles] = await Promise.all([
    systemDb
      .select({ circleId: circleMemberships.circleId })
      .from(circleMemberships)
      .where(and(eq(circleMemberships.userId, actorId), isNull(circleMemberships.leftAt))),
    systemDb
      .select({ id: circleRoles.id })
      .from(circleRoles)
      .where(and(eq(circleRoles.circleId, circleId), eq(circleRoles.mentorId, actorId))),
  ]);

  return resolveCirclePermissions({
    actorId,
    circle: chain.circle,
    ancestors: chain.ancestors,
    activeMembershipCircleIds: memberships.map((row) => row.circleId),
    mentoredRoleIds: mentoredRoles.map((row) => row.id),
  });
}

export async function getAssociationRoot() {
  const [root] = await systemDb.select().from(circles).where(eq(circles.kind, "association"));
  return root ?? null;
}

export async function isSystemSecretary(actorId: string): Promise<boolean> {
  const root = await getAssociationRoot();
  return Boolean(root && root.ownerId === actorId);
}

export async function getAllCirclesMap(): Promise<Map<string, typeof circles.$inferSelect>> {
  const rows = await systemDb.select().from(circles);
  return new Map(rows.map((r) => [r.id, r]));
}

export function buildAncestorsFromMap(
  circle: CircleNode,
  circleMap: Map<string, CircleNode>
): CircleNode[] {
  const ancestors: CircleNode[] = [];
  const seen = new Set([circle.id]);
  let parentId = circle.parentId;
  while (parentId) {
    if (seen.has(parentId)) throw new Error("چرخه در ساختار Circle وجود دارد.");
    seen.add(parentId);
    const parent = circleMap.get(parentId);
    if (!parent) throw new Error("زنجیرهٔ بالادستی Circle ناقص است.");
    ancestors.push(parent);
    parentId = parent.parentId;
  }
  return ancestors;
}

export function collectDescendantCircleIds(
  rootId: string,
  allCircles: Array<{ id: string; parentId: string | null }>
): string[] {
  const byParent = new Map<string, string[]>();
  for (const c of allCircles) {
    if (!c.parentId) continue;
    const list = byParent.get(c.parentId) ?? [];
    list.push(c.id);
    byParent.set(c.parentId, list);
  }
  const result: string[] = [];
  const queue = [rootId];
  const visited = new Set<string>([rootId]);
  while (queue.length > 0) {
    const current = queue.shift()!;
    const children = byParent.get(current) ?? [];
    for (const childId of children) {
      if (!visited.has(childId)) {
        visited.add(childId);
        result.push(childId);
        queue.push(childId);
      }
    }
  }
  return result;
}

export async function getVisibleCirclesForUser(actorId: string) {
  const [allCircles, memberships, mentoredRoles] = await Promise.all([
    systemDb.select().from(circles),
    systemDb
      .select({ circleId: circleMemberships.circleId })
      .from(circleMemberships)
      .where(and(eq(circleMemberships.userId, actorId), isNull(circleMemberships.leftAt))),
    systemDb
      .select({ id: circleRoles.id, circleId: circleRoles.circleId })
      .from(circleRoles)
      .where(eq(circleRoles.mentorId, actorId)),
  ]);

  const circleMap = new Map(allCircles.map((c) => [c.id, c]));
  const activeMemberIds = new Set(memberships.map((m) => m.circleId));
  const mentoredByCircle = new Map<string, string[]>();
  for (const r of mentoredRoles) {
    const list = mentoredByCircle.get(r.circleId) ?? [];
    list.push(r.id);
    mentoredByCircle.set(r.circleId, list);
  }

  return allCircles.map((circle) => {
    const ancestors = buildAncestorsFromMap(circle, circleMap);
    const isOwner = isAncestorOwner(actorId, circle, ancestors);
    const isDirectOwner = circle.ownerId === actorId;
    const isMember = activeMemberIds.has(circle.id);
    const roleIds = mentoredByCircle.get(circle.id) ?? [];
    const perms = resolveCirclePermissions({
      actorId,
      circle,
      ancestors,
      activeMembershipCircleIds: Array.from(activeMemberIds),
      mentoredRoleIds: roleIds,
    });
    return {
      circle,
      ownerTitle: ownerTitle(circle),
      isDirectOwner,
      isAncestorOwner: isOwner,
      isMember,
      mentoredRoleIds: roleIds,
      permissions: {
        canView: perms.canView,
        canManageCircle: perms.canManageCircle,
        canManageMembers: perms.canManageMembers,
        canCreateChild: perms.canCreateChild,
        canSendCircleNotification: perms.canSendCircleNotification,
      },
    };
  });
}

export function activeTaskMentors() {
  return systemDb.select({ roleId: circleRoles.id, circleId: circleRoles.circleId, userId: systemUsers.id })
    .from(circleRoles)
    .innerJoin(systemUsers, and(eq(systemUsers.id, circleRoles.mentorId), eq(systemUsers.isActive, true)))
    .innerJoin(circleMemberships, and(
      eq(circleMemberships.userId, systemUsers.id), eq(circleMemberships.circleId, circleRoles.circleId),
      isNull(circleMemberships.leftAt)
    ));
}

/**
 * Resolves the nearest responsible reviewer for a task per spec §7.7:
 * 1) Active Mentor of task.roleId if present
 * 2) Otherwise Owner of the task's event Circle (or nearest ancestor if needed)
 */
export async function findNearestTaskReviewer(task: {
  eventId: string;
  roleId: string | null;
}): Promise<string> {
  if (task.roleId) {
    const [mentor] = await activeTaskMentors().where(and(
      eq(circleRoles.id, task.roleId), eq(circleRoles.circleId, task.eventId)
    ));
    if (mentor) return mentor.userId;
  }

  const [eventCircle] = await systemDb
    .select({ ownerId: circles.ownerId })
    .from(circles)
    .where(eq(circles.id, task.eventId));
  if (!eventCircle) {
    throw new Error("رویداد مرتبط با تسک یافت نشد.");
  }
  return eventCircle.ownerId;
}

export async function getActiveMemberIdsInCircles(circleIds: string[]): Promise<Set<string>> {
  if (circleIds.length === 0) return new Set();
  const rows = await systemDb
    .select({ userId: circleMemberships.userId })
    .from(circleMemberships)
    .where(and(inArray(circleMemberships.circleId, circleIds), isNull(circleMemberships.leftAt)));
  return new Set(rows.map((r) => r.userId));
}
