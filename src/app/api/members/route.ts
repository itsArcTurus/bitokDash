import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  associationMemberships,
  bitMemberships,
  bits,
  users,
} from "@/db/schema";
import { getAuthedContextWithPerms, jsonErr, jsonOk } from "@/lib/api-helpers";

export async function GET() {
  const ctx = await getAuthedContextWithPerms();
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);

  const assocMembers = await db
    .select({
      id: users.id,
      username: users.username,
      fullName: users.fullName,
      avatarColor: users.avatarColor,
      associationRole: associationMemberships.role,
      joinedAt: associationMemberships.joinedAt,
    })
    .from(associationMemberships)
    .innerJoin(users, eq(users.id, associationMemberships.userId))
    .where(eq(associationMemberships.associationId, ctx.association.id))
    .orderBy(asc(associationMemberships.joinedAt));

  const assocBitMemberships = await db
    .select({
      bitId: bitMemberships.bitId,
      bitName: bits.name,
      bitSlug: bits.slug,
      bitColor: bits.color,
      userId: bitMemberships.userId,
      role: bitMemberships.role,
    })
    .from(bitMemberships)
    .innerJoin(bits, eq(bits.id, bitMemberships.bitId))
    .where(eq(bits.associationId, ctx.association.id));

  return jsonOk({
    members: assocMembers.map((m) => ({
      ...m,
      bitRoles: assocBitMemberships
        .filter((bm) => bm.userId === m.id)
        .map((bm) => ({
          bitId: bm.bitId,
          bitName: bm.bitName,
          bitSlug: bm.bitSlug,
          bitColor: bm.bitColor,
          role: bm.role,
        })),
    })),
  });
}
