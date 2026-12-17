import { and, asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  aiSettings,
  associationMemberships,
  bitMemberships,
  bits,
  directMessages,
  users,
} from "@/db/schema";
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
      joinedAt: associationMemberships.joinedAt,
    })
    .from(associationMemberships)
    .innerJoin(users, eq(users.id, associationMemberships.userId))
    .where(eq(associationMemberships.associationId, ctx.association.id))
    .orderBy(asc(associationMemberships.joinedAt));

  const allBitMemberships = await db
    .select({
      bitId: bitMemberships.bitId,
      userId: bitMemberships.userId,
      role: bitMemberships.role,
    })
    .from(bitMemberships)
    .innerJoin(bits, eq(bits.id, bitMemberships.bitId))
    .where(eq(bits.associationId, ctx.association.id));

  // AI API key connection status
  let aiConnected = false;
  let aiProvider: "gemini" | "openai" =
    process.env.AI_PROVIDER === "openai" ? "openai" : "gemini";
  let aiSource: "db" | "env" | "none" = "none";

  try {
    const [aiRow] = await db
      .select()
      .from(aiSettings)
      .where(eq(aiSettings.associationId, ctx.association.id));

    if (aiRow?.apiKey?.trim()) {
      aiConnected = true;
      aiProvider = aiRow.provider;
      aiSource = "db";
    } else if (
      process.env.GEMINI_API_KEY?.trim() ||
      process.env.AI_API_KEY?.trim()
    ) {
      aiConnected = true;
      aiSource = "env";
    }
  } catch {
    if (
      process.env.GEMINI_API_KEY?.trim() ||
      process.env.AI_API_KEY?.trim()
    ) {
      aiConnected = true;
      aiSource = "env";
    }
  }

  // Unread direct messages count
  let unreadMessagesCount = 0;
  try {
    const [unreadRow] = await db
      .select({ count: sql<number>`count(*)` })
      .from(directMessages)
      .where(
        and(
          eq(directMessages.associationId, ctx.association.id),
          eq(directMessages.recipientId, ctx.user.id),
          eq(directMessages.isRead, false)
        )
      );
    unreadMessagesCount = Number(unreadRow?.count ?? 0);
  } catch {
    unreadMessagesCount = 0;
  }

  return jsonOk({
    user: ctx.user,
    association: ctx.association,
    associations: ctx.associations,
    terms: ctx.terms,
    activeTerm: ctx.activeTerm,
    demoSwitcherEnabled: process.env.ENABLE_DEMO_SWITCHER === "true",
    aiStatus: {
      connected: aiConnected,
      provider: aiProvider,
      source: aiSource,
    },
    unreadMessagesCount,
    permissions: {
      associationRole: ctx.permissions.associationRole,
      isSecretary: ctx.permissions.isSecretary,
      isCoreCircle: ctx.permissions.isCoreCircle,
      coordinatedBitIds: ctx.permissions.coordinatedBitIds,
      memberBitIds: ctx.permissions.memberBitIds,
      mentorBitIds: ctx.permissions.mentorBitIds,
      mentorTagIds: ctx.permissions.mentorTagIds,
      coreCircleUserIds: ctx.permissions.coreCircleUserIds,
      canViewAssociationOverview: ctx.permissions.canViewAssociationOverview,
      canViewAllTasks: ctx.permissions.canViewAllTasks,
      canViewMeetings: ctx.permissions.canViewMeetings,
      canManageBits: ctx.permissions.canManageBits,
      canManageTerms: ctx.permissions.canManageTerms,
      canManageInvites: ctx.permissions.canManageInvites,
      canViewAnyWorkload: ctx.permissions.canViewAnyWorkload,
      canCreateAnyMeeting: ctx.permissions.canCreateAnyMeeting,
    },
    bits: assocBits,
    members: assocMembers.map((m) => ({
      ...m,
      bitRoles: allBitMemberships.filter((bm) => bm.userId === m.id),
    })),
  });
}
