import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import { and, eq } from "drizzle-orm";
import { systemDb } from "@/db/system-db";
import { systemUsers } from "@/db/system-schema";

const SESSION_COOKIE_NAME = "bitok_session";

function getJwtSecret(): Uint8Array {
  const secret =
    process.env.JWT_SECRET || "bitok-dev-secret-change-in-production-32chars";
  if (process.env.NODE_ENV === "production" && (secret.length < 32 || secret === "bitok-dev-secret-change-in-production-32chars")) {
    throw new Error("Set a unique JWT_SECRET of at least 32 characters.");
  }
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

export interface SystemSessionPayload {
  userId: string;
  username: string;
}

export async function createSystemSessionToken(
  payload: SystemSessionPayload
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

export async function verifySystemSessionToken(
  token: string
): Promise<SystemSessionPayload | null> {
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

export async function setSystemSessionCookie(token: string) {
  const jar = await cookies();
  jar.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 14,
  });
}

export async function clearSystemSessionCookie() {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE_NAME);
}

export interface ActiveSystemUser {
  id: string;
  username: string;
  fullName: string;
  isActive: boolean;
  isCoreMember: boolean;
  onboardingCompleted: boolean;
  createdAt: string;
}

export async function getCurrentSystemUser(): Promise<ActiveSystemUser | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const session = await verifySystemSessionToken(token);
  if (!session) return null;

  const [user] = await systemDb
    .select({
      id: systemUsers.id,
      username: systemUsers.username,
      fullName: systemUsers.fullName,
      isActive: systemUsers.isActive,
      isCoreMember: systemUsers.isCoreMember,
      onboardingCompleted: systemUsers.onboardingCompleted,
      createdAt: systemUsers.createdAt,
    })
    .from(systemUsers)
    .where(and(eq(systemUsers.id, session.userId), eq(systemUsers.isActive, true)));

  return user ?? null;
}

export function jsonOk<T>(data: T, status = 200) {
  return NextResponse.json(data, { status });
}

export function jsonErr(error: string, status = 400) {
  return NextResponse.json({ error }, { status });
}

export class DomainError extends Error {
  readonly status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "DomainError";
    this.status = status;
  }
}

export function handleRouteError(err: unknown, fallbackMessage = "خطای داخلی سرور.") {
  if (err instanceof DomainError) {
    return jsonErr(err.message, err.status);
  }
  if (err instanceof Error) {
    const msg = err.message;
    if (/مجوز|دسترسی|مجاز نیست|فقط/.test(msg)) {
      return jsonErr(msg, 403);
    }
    if (/یافت نشد/.test(msg)) {
      return jsonErr(msg, 404);
    }
    if (/قبلاً|هم‌زمان|تکراری/.test(msg)) {
      return jsonErr(msg, 409);
    }
    return jsonErr(msg, 400);
  }
  return jsonErr(fallbackMessage, 500);
}
