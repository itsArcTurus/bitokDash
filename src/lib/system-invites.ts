import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, exists, gt, inArray, isNull, or } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { systemDb } from "@/db/system-db";
import { circleMemberships, circleRoles, circles, systemAudit, systemInvites, systemUsers } from "@/db/system-schema";
import { DomainError, hashPassword } from "@/lib/system-auth";

type Reader = Pick<typeof systemDb, "select">;
type Account = { username: string; fullName: string; password: string };
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");
const invalidInvite = () => new DomainError("این لینک دعوت نامعتبر، منقضی یا استفاده‌شده است.", 404);

export async function getInviteScope(actorId: string, db: Reader = systemDb) {
  const child = alias(circles, "invite_child");
  const activeActor = db.select({ id: systemUsers.id }).from(systemUsers)
    .where(and(eq(systemUsers.id, actorId), eq(systemUsers.isActive, true)));
  const owned = db.select({ id: child.id }).from(child)
    .where(and(eq(child.ownerId, actorId), eq(child.status, "active"),
      inArray(child.kind, ["bit", "event", "workgroup"])));
  const mentored = db.select({ id: circleRoles.id }).from(circleRoles)
    .innerJoin(child, eq(child.id, circleRoles.circleId))
    .innerJoin(circleMemberships, and(eq(circleMemberships.circleId, child.id),
      eq(circleMemberships.userId, actorId), isNull(circleMemberships.leftAt)))
    .where(and(eq(circleRoles.mentorId, actorId), eq(child.status, "active")));
  const [root] = await db.select({ id: circles.id, ownerId: circles.ownerId }).from(circles)
    .where(and(eq(circles.kind, "association"), eq(circles.status, "active"),
      exists(activeActor), or(eq(circles.ownerId, actorId), exists(owned), exists(mentored))));
  return root ? { rootId: root.id, isSecretary: root.ownerId === actorId } : null;
}

async function requireScope(actorId: string, db: Reader = systemDb) {
  const scope = await getInviteScope(actorId, db);
  if (!scope) throw new DomainError("مجوز ساخت یا مدیریت دعوت‌نامه ندارید.", 403);
  return scope;
}

export async function listInvites(actorId: string) {
  const scope = await requireScope(actorId);
  return systemDb.select({
    id: systemInvites.id, createdAt: systemInvites.createdAt, expiresAt: systemInvites.expiresAt,
    redeemedAt: systemInvites.redeemedAt, revokedAt: systemInvites.revokedAt,
    creatorName: systemUsers.fullName,
  }).from(systemInvites)
    .innerJoin(systemUsers, eq(systemUsers.id, systemInvites.createdById))
    .where(and(eq(systemInvites.associationId, scope.rootId),
      scope.isSecretary ? undefined : eq(systemInvites.createdById, actorId)))
    .orderBy(desc(systemInvites.createdAt)).limit(30);
}

export async function createInvite(actorId: string) {
  const token = randomBytes(32).toString("base64url");
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const expiresAt = new Date(Date.parse(createdAt) + WEEK_MS).toISOString();
  await systemDb.transaction(async tx => {
    const scope = await requireScope(actorId, tx);
    await tx.insert(systemInvites).values({
      id, associationId: scope.rootId, createdById: actorId, tokenHash: tokenHash(token), createdAt, expiresAt,
    });
    await tx.insert(systemAudit).values({
      id: crypto.randomUUID(), circleId: scope.rootId, actorId, entityType: "invite", entityId: id,
      action: "invite.created", createdAt,
    });
  });
  return { id, path: "/invite/" + token, expiresAt };
}

export async function revokeInvite(actorId: string, id: string) {
  await systemDb.transaction(async tx => {
    const scope = await requireScope(actorId, tx);
    const now = new Date().toISOString();
    const [revoked] = await tx.update(systemInvites).set({ revokedAt: now }).where(and(
      eq(systemInvites.id, id), eq(systemInvites.associationId, scope.rootId),
      scope.isSecretary ? undefined : eq(systemInvites.createdById, actorId),
      isNull(systemInvites.revokedAt), isNull(systemInvites.redeemedAt), gt(systemInvites.expiresAt, now),
    )).returning({ id: systemInvites.id });
    if (!revoked) throw new DomainError("دعوت‌نامهٔ قابل لغو یافت نشد.", 404);
    await tx.insert(systemAudit).values({
      id: crypto.randomUUID(), circleId: scope.rootId, actorId, entityType: "invite", entityId: id,
      action: "invite.revoked", createdAt: now,
    });
  });
}

async function findValidInvite(token: string, db: Reader = systemDb) {
  const [match] = await db.select({
    id: systemInvites.id, associationId: systemInvites.associationId, creatorId: systemInvites.createdById,
    associationName: circles.title, expiresAt: systemInvites.expiresAt,
  }).from(systemInvites)
    .innerJoin(circles, eq(circles.id, systemInvites.associationId))
    .where(and(eq(systemInvites.tokenHash, tokenHash(token)), isNull(systemInvites.revokedAt),
      isNull(systemInvites.redeemedAt), gt(systemInvites.expiresAt, new Date().toISOString()),
      eq(circles.kind, "association"), eq(circles.status, "active")));
  if (!match || (await getInviteScope(match.creatorId, db))?.rootId !== match.associationId) throw invalidInvite();
  return match;
}

export async function previewInvite(token: string) {
  const { associationName, expiresAt } = await findValidInvite(token);
  return { associationName, expiresAt };
}

export async function redeemInvite(token: string, actorId: string | null, account?: Account) {
  // Check the token before performing an expensive password hash.
  await findValidInvite(token);
  if (!actorId && !account) throw new DomainError("اطلاعات ساخت حساب را وارد کنید.");
  const passwordHash = !actorId && account ? await hashPassword(account.password) : null;

  return systemDb.transaction(async tx => {
    const invite = await findValidInvite(token, tx);
    const now = new Date().toISOString();
    let user: { id: string; username: string };
    if (actorId) {
      const [existing] = await tx.select({ id: systemUsers.id, username: systemUsers.username }).from(systemUsers)
        .where(and(eq(systemUsers.id, actorId), eq(systemUsers.isActive, true)));
      if (!existing) throw new DomainError("دوباره وارد حساب خود شوید.", 401);
      user = existing;
      const [membership] = await tx.select({ id: circleMemberships.id }).from(circleMemberships)
        .where(and(eq(circleMemberships.circleId, invite.associationId),
          eq(circleMemberships.userId, user.id), isNull(circleMemberships.leftAt)));
      if (membership) return { ...user, alreadyMember: true };
    } else {
      if (!account || !passwordHash) throw new DomainError("اطلاعات ساخت حساب را وارد کنید.");
      user = { id: crypto.randomUUID(), username: account.username.toLowerCase() };
      const [inserted] = await tx.insert(systemUsers).values({
        ...user, fullName: account.fullName, passwordHash, createdAt: now,
      }).onConflictDoNothing({ target: systemUsers.username }).returning({ id: systemUsers.id });
      if (!inserted) throw new DomainError("این نام کاربری در حال استفاده است. اگر حساب از قبل برای شماست، وارد شوید.", 409);
    }

    const [redeemed] = await tx.update(systemInvites).set({ redeemedAt: now, redeemedById: user.id })
      .where(and(eq(systemInvites.id, invite.id), isNull(systemInvites.redeemedAt),
        isNull(systemInvites.revokedAt), gt(systemInvites.expiresAt, now)))
      .returning({ id: systemInvites.id });
    if (!redeemed) throw invalidInvite();

    await tx.insert(circleMemberships).values({
      id: crypto.randomUUID(), circleId: invite.associationId, userId: user.id, joinedAt: now,
    });
    await tx.insert(systemAudit).values({
      id: crypto.randomUUID(), circleId: invite.associationId, actorId: user.id,
      entityType: "invite", entityId: invite.id, action: "invite.redeemed", createdAt: now,
    });
    return { ...user, alreadyMember: false };
  });
}
