import { and, eq, isNull } from "drizzle-orm";
import { systemDb } from "@/db/system-db";
import { circleMemberships, circleRoles, circles, roleMembers, systemAudit, systemUsers } from "@/db/system-schema";
import { assertCirclePlacement, assertOwnerReplacement, type CircleKind } from "./system-rules";
import { getCirclePermissions } from "./system-permissions";

const timestamp = () => new Date().toISOString();

async function assertActiveUser(userId: string) {
  const [user] = await systemDb.select({ id: systemUsers.id }).from(systemUsers).where(and(eq(systemUsers.id, userId), eq(systemUsers.isActive, true)));
  if (!user) throw new Error("کاربر فعال یافت نشد.");
}

async function requireCircleOwner(actorId: string, circleId: string) {
  const permissions = await getCirclePermissions(actorId, circleId);
  if (!permissions?.canManageCircle) throw new Error("مجوز مدیریت این Circle را ندارید.");
}

async function assertCircleMember(userId: string, circleId: string) {
  const [member] = await systemDb.select({ id: circleMemberships.id }).from(circleMemberships).where(and(eq(circleMemberships.userId, userId), eq(circleMemberships.circleId, circleId), isNull(circleMemberships.leftAt)));
  if (!member) throw new Error("فرد عضو فعال این Circle نیست.");
}

export async function createCircle(input: { actorId: string; parentId: string; kind: Exclude<CircleKind, "association">; title: string; description?: string; slug?: string; ownerId: string }) {
  if (!input.title.trim()) throw new Error("عنوان Circle الزامی است.");
  await requireCircleOwner(input.actorId, input.parentId);
  await assertActiveUser(input.ownerId);
  const [parent] = await systemDb.select().from(circles).where(eq(circles.id, input.parentId));
  if (!parent) throw new Error("Circle بالادستی یافت نشد.");
  const depth = assertCirclePlacement(parent, input.kind);
  const now = timestamp();
  const id = crypto.randomUUID();
  await systemDb.transaction(async (tx) => {
    await tx.insert(circles).values({ id, parentId: parent.id, kind: input.kind, title: input.title.trim(), description: input.description?.trim() ?? "", slug: input.slug ?? null, depth, ownerId: input.ownerId, createdAt: now });
    await tx.insert(circleMemberships).values({ id: crypto.randomUUID(), circleId: id, userId: input.ownerId, joinedAt: now });
    await tx.insert(systemAudit).values({ id: crypto.randomUUID(), circleId: id, actorId: input.actorId, entityType: "circle", entityId: id, action: "circle.created", afterJson: JSON.stringify({ kind: input.kind, ownerId: input.ownerId }), createdAt: now });
  });
  return id;
}

export async function replaceCircleOwner(input: { actorId: string; circleId: string; nextOwnerId: string }) {
  const [circle] = await systemDb.select().from(circles).where(eq(circles.id, input.circleId));
  if (!circle) throw new Error("Circle یافت نشد.");
  await requireCircleOwner(input.actorId, circle.parentId ?? circle.id);
  await assertActiveUser(input.nextOwnerId);
  assertOwnerReplacement(circle.ownerId, input.nextOwnerId);
  const now = timestamp();
  await systemDb.transaction(async (tx) => {
    const [existing] = await tx.select({ id: circleMemberships.id }).from(circleMemberships).where(and(eq(circleMemberships.circleId, circle.id), eq(circleMemberships.userId, input.nextOwnerId), isNull(circleMemberships.leftAt)));
    if (!existing) await tx.insert(circleMemberships).values({ id: crypto.randomUUID(), circleId: circle.id, userId: input.nextOwnerId, joinedAt: now });
    const updated = await tx.update(circles).set({ ownerId: input.nextOwnerId }).where(and(eq(circles.id, circle.id), eq(circles.ownerId, circle.ownerId))).returning({ id: circles.id });
    if (updated.length !== 1) throw new Error("Owner هم‌زمان تغییر کرده است؛ دوباره تلاش کنید.");
    await tx.insert(systemAudit).values({ id: crypto.randomUUID(), circleId: circle.id, actorId: input.actorId, entityType: "circle", entityId: circle.id, action: "circle.owner_replaced", beforeJson: JSON.stringify({ ownerId: circle.ownerId }), afterJson: JSON.stringify({ ownerId: input.nextOwnerId }), createdAt: now });
  });
}

export async function addCircleMember(input: { actorId: string; circleId: string; userId: string }) {
  await requireCircleOwner(input.actorId, input.circleId);
  await assertActiveUser(input.userId);
  const now = timestamp();
  await systemDb.transaction(async (tx) => {
    await tx.insert(circleMemberships).values({ id: crypto.randomUUID(), circleId: input.circleId, userId: input.userId, joinedAt: now });
    await tx.insert(systemAudit).values({ id: crypto.randomUUID(), circleId: input.circleId, actorId: input.actorId, entityType: "membership", entityId: input.userId, action: "member.joined", createdAt: now });
  });
}

export async function createCircleRole(input: { actorId: string; circleId: string; title: string; mentorId?: string }) {
  if (!input.title.trim()) throw new Error("عنوان نقش الزامی است.");
  await requireCircleOwner(input.actorId, input.circleId);
  const [circle] = await systemDb.select({ ownerId: circles.ownerId }).from(circles).where(eq(circles.id, input.circleId));
  if (input.mentorId === circle?.ownerId) throw new Error("Owner در Circle خودش نقش کاری دیگری نمی‌گیرد.");
  if (input.mentorId) await assertCircleMember(input.mentorId, input.circleId);
  const now = timestamp();
  const id = crypto.randomUUID();
  await systemDb.transaction(async (tx) => {
    await tx.insert(circleRoles).values({ id, circleId: input.circleId, title: input.title.trim(), mentorId: input.mentorId ?? null, createdAt: now });
    await tx.insert(systemAudit).values({ id: crypto.randomUUID(), circleId: input.circleId, actorId: input.actorId, entityType: "role", entityId: id, action: "role.created", createdAt: now });
  });
  return id;
}

export async function addRoleMember(input: { actorId: string; roleId: string; userId: string }) {
  const [role] = await systemDb.select().from(circleRoles).where(eq(circleRoles.id, input.roleId));
  if (!role) throw new Error("نقش یافت نشد.");
  const permissions = await getCirclePermissions(input.actorId, role.circleId);
  if (!permissions?.canManageRole(role.id)) throw new Error("مجوز مدیریت این نقش را ندارید.");
  const [circle] = await systemDb.select({ ownerId: circles.ownerId }).from(circles).where(eq(circles.id, role.circleId));
  if (input.userId === circle?.ownerId) throw new Error("Owner در Circle خودش نقش کاری دیگری نمی‌گیرد.");
  await assertCircleMember(input.userId, role.circleId);
  const now = timestamp();
  await systemDb.transaction(async (tx) => {
    await tx.insert(roleMembers).values({ id: crypto.randomUUID(), roleId: role.id, userId: input.userId, joinedAt: now });
    await tx.insert(systemAudit).values({ id: crypto.randomUUID(), circleId: role.circleId, actorId: input.actorId, entityType: "role_membership", entityId: role.id, action: "role.member_added", afterJson: JSON.stringify({ userId: input.userId }), createdAt: now });
  });
}
