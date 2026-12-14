import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { associationMemberships, associations, users } from "@/db/schema";

const SESSION_COOKIE_NAME = "bitok_session";
const ASSOC_COOKIE_NAME = "bitok_assoc";

function getJwtSecret(): Uint8Array {
  const secret =
    process.env.JWT_SECRET || "bitok-dev-secret-change-in-production-32chars";
  return new TextEncoder().encode(secret);
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 10);
}

export async function verifyPassword(
  plain: string,
  hash: string
): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

export interface SessionPayload {
  userId: string;
  username: string;
}

export async function createSessionToken(
  payload: SessionPayload
): Promise<string> {
  return new SignJWT({
    userId: payload.userId,
    username: payload.username,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("14d")
    .sign(getJwtSecret());
}

export async function verifySessionToken(
  token: string
): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecret());
    if (
      typeof payload.userId === "string" &&
      typeof payload.username === "string"
    ) {
      return { userId: payload.userId, username: payload.username };
    }
    return null;
  } catch {
    return null;
  }
}

export async function setSessionCookie(token: string) {
  const jar = await cookies();
  jar.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 14,
  });
}

export async function clearSessionCookie() {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE_NAME);
}

export async function setActiveAssociationCookie(associationId: string) {
  const jar = await cookies();
  jar.set(ASSOC_COOKIE_NAME, associationId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export async function getCurrentUser() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const session = await verifySessionToken(token);
  if (!session) return null;

  const [user] = await db
    .select({
      id: users.id,
      username: users.username,
      fullName: users.fullName,
      email: users.email,
      avatarColor: users.avatarColor,
      mustChangePassword: users.mustChangePassword,
    })
    .from(users)
    .where(eq(users.id, session.userId));

  return user ?? null;
}

export async function getActiveAssociationForUser(userId: string) {
  const jar = await cookies();
  const preferredId = jar.get(ASSOC_COOKIE_NAME)?.value;

  const memberships = await db
    .select({
      id: associations.id,
      slug: associations.slug,
      name: associations.name,
      description: associations.description,
      role: associationMemberships.role,
    })
    .from(associationMemberships)
    .innerJoin(
      associations,
      eq(associations.id, associationMemberships.associationId)
    )
    .where(eq(associationMemberships.userId, userId));

  if (memberships.length === 0) return null;
  if (preferredId) {
    const found = memberships.find((m) => m.id === preferredId);
    if (found) return { active: found, all: memberships };
  }
  return { active: memberships[0], all: memberships };
}

export async function requireAuthContext() {
  const user = await getCurrentUser();
  if (!user) return null;

  const assocCtx = await getActiveAssociationForUser(user.id);
  if (!assocCtx) return null;

  return {
    user,
    association: assocCtx.active,
    associations: assocCtx.all,
  };
}

export async function isUserMemberOfAssociation(
  userId: string,
  associationId: string
): Promise<boolean> {
  const [row] = await db
    .select({ id: associationMemberships.id })
    .from(associationMemberships)
    .where(
      and(
        eq(associationMemberships.userId, userId),
        eq(associationMemberships.associationId, associationId)
      )
    );
  return Boolean(row);
}
