import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { associationMemberships, bitMemberships, bits, users } from "@/db/schema";
import { getAuthedContextWithPerms, jsonErr, jsonOk } from "@/lib/api-helpers";

export async function GET() {
  const ctx = await getAuthedContextWithPerms();
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);

  const assocBits = await db
    .select()
    .from(bits)
    .where(eq(bits.associationId, ctx.association.id));

  const assocMembers = await db
    .select({
      id: users.id,
      username: users.username,
      fullName: users.fullName,
      avatarColor: users.avatarColor,
      associationRole: associationMemberships.role,
    })
    .from(associationMemberships)
    .innerJoin(users, eq(users.id, associationMemberships.userId))
    .where(eq(associationMemberships.associationId, ctx.association.id));

  const allBitMemberships = await db
    .select({
      bitId: bitMemberships.bitId,
      userId: bitMemberships.userId,
      role: bitMemberships.role,
    })
    .from(bitMemberships)
    .innerJoin(bits, eq(bits.id, bitMemberships.bitId))
    .where(eq(bits.associationId, ctx.association.id));

  return jsonOk({
    user: ctx.user,
    association: ctx.association,
    associations: ctx.associations,
    terms: ctx.terms,
    activeTerm: ctx.activeTerm,
    demoSwitcherEnabled: process.env.ENABLE_DEMO_SWITCHER === "true",
    permissions: {
      associationRole: ctx.permissions.associationRole,
      isSecretary: ctx.permissions.isSecretary,
      coordinatedBitIds: ctx.permissions.coordinatedBitIds,
      memberBitIds: ctx.permissions.memberBitIds,
      mentorBitIds: ctx.permissions.mentorBitIds,
      canManageBits: ctx.permissions.canManageBits,
      canManageTerms: ctx.permissions.canManageTerms,
      canManageInvites: ctx.permissions.canManageInvites,
      canViewAnyWorkload: ctx.permissions.canViewAnyWorkload,
    },
    bits: assocBits,
    members: assocMembers.map((m) => ({
      ...m,
      bitRoles: allBitMemberships.filter((bm) => bm.userId === m.id),
    })),
  });
}
