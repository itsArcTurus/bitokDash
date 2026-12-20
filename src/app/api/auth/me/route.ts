import { isDemoAccount } from "@/lib/demo-accounts";
import { and, eq, isNull, sql } from "drizzle-orm";
import { logSystemDatabaseError, systemDb } from "@/db/system-db";
import {
  systemTerms,
  systemAiSettings,
  systemDirectMessages,
  systemNotifications,
  taskRequests,
} from "@/db/system-schema";
import { getCurrentSystemUser, jsonErr, jsonOk } from "@/lib/system-auth";
import { getInviteScope } from "@/lib/system-invites";
import {
  getAssociationRoot,
  getVisibleCirclesForUser,
} from "@/lib/system-permissions";

async function getProfile() {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  const [root, visibleEntries, unreadRows, unreadMsgRows, pendingReqRows, aiRow, inviteScope] =
    await Promise.all([
      getAssociationRoot(),
      getVisibleCirclesForUser(user.id),
      systemDb
        .select({ count: sql<number>`count(*)` })
        .from(systemNotifications)
        .where(
          and(
            eq(systemNotifications.recipientId, user.id),
            isNull(systemNotifications.readAt)
          )
        ),
      systemDb
        .select({ count: sql<number>`count(*)` })
        .from(systemDirectMessages)
        .where(
          and(
            eq(systemDirectMessages.recipientId, user.id),
            eq(systemDirectMessages.isRead, false)
          )
        ),
      systemDb
        .select({ count: sql<number>`count(*)` })
        .from(taskRequests)
        .where(
          and(
            eq(taskRequests.reviewerId, user.id),
            eq(taskRequests.status, "pending")
          )
        ),
      systemDb
        .select()
        .from(systemAiSettings)
        .limit(1)
        .then((r) => r[0] ?? null)
        .catch(() => null),
      getInviteScope(user.id),
    ]);

  const isSecretary = Boolean(root && root.ownerId === user.id);
  const ownedBitIds = visibleEntries
    .filter((e) => e.circle.kind === "bit" && e.permissions.canManageCircle)
    .map((e) => e.circle.id);
  const coordinatedEventIds = visibleEntries
    .filter(
      (e) =>
        (e.circle.kind === "event" || e.circle.kind === "workgroup") &&
        e.permissions.canManageCircle
    )
    .map((e) => e.circle.id);
  const memberBitIds = visibleEntries
    .filter((e) => e.circle.kind === "bit" && e.isMember)
    .map((e) => e.circle.id);
  const memberCircleIds = visibleEntries
    .filter((e) => e.isMember)
    .map((e) => e.circle.id);
  const mentoredRoleIds = visibleEntries.flatMap((e) => e.mentoredRoleIds);
  const isCoreCircle = isSecretary || ownedBitIds.length > 0;
  const isCoordinator = coordinatedEventIds.length > 0;
  const isMentor = mentoredRoleIds.length > 0;
  const canViewTrash = isSecretary || ownedBitIds.length > 0 || isCoordinator || isMentor;
  const canUseAi = canViewTrash;
  const canCreateAnyMeeting = isSecretary || ownedBitIds.length > 0 || isCoordinator;
  const canManageStandaloneTasks = isSecretary || ownedBitIds.length > 0;

  let aiConnected = false;
  let aiProvider: "gemini" | "openai" =
    process.env.AI_PROVIDER === "openai" ? "openai" : "gemini";
  let aiSource: "db" | "env" | "none" = "none";

  if (aiRow?.apiKey?.trim()) {
    aiConnected = true;
    aiProvider = aiRow.provider;
    aiSource = "db";
  } else if (process.env.GEMINI_API_KEY?.trim() || process.env.AI_API_KEY?.trim()) {
    aiConnected = true;
    aiSource = "env";
  }

  const terms=await systemDb.select().from(systemTerms);
  return jsonOk({
    terms,activeTerm:terms.find(t=>t.isActive),
    user,
    association: root
      ? { id: root.id, slug: root.slug, title: root.title, description: root.description, ownerId: root.ownerId }
      : null,
    isSecretary,
    demoSwitcherEnabled: process.env.ENABLE_DEMO_SWITCHER === "true" && isDemoAccount(user.id, user.username),
    canManageInvites: Boolean(inviteScope),
    permissions: {
      associationRole: isSecretary ? "secretary" : isCoreCircle ? "core_member" : "member",
      isSecretary,
      isCoreCircle,
      isAssociationMember: !isSecretary && memberCircleIds.filter((id) => id !== root?.id).length === 0 && !isCoordinator && !isMentor,
      coordinatedBitIds: ownedBitIds,
      coordinatedEventIds,
      memberBitIds,
      memberCircleIds,
      mentorBitIds: [],
      mentorTagIds: mentoredRoleIds,
      mentoredRoleIds,
      coreCircleUserIds: [],
      canViewAssociationOverview: true,
      canViewAllTasks: isSecretary,
      canViewMeetings: true,
      canManageBits: isSecretary,
      canManageTerms: isSecretary,
      canManageInvites: Boolean(inviteScope),
      canViewAnyWorkload: isCoreCircle || isCoordinator || isMentor,
      canCreateAnyMeeting,
      canManageStandaloneTasks,
      canViewTrash,
      canUseAi,
    },
    unreadNotificationsCount: Number(unreadRows[0]?.count ?? 0),
    unreadMessagesCount: Number(unreadMsgRows[0]?.count ?? 0),
    pendingReviewRequestsCount: Number(pendingReqRows[0]?.count ?? 0),
    aiStatus: {
      connected: aiConnected,
      provider: aiProvider,
      source: aiSource,
    },
    circles: visibleEntries
      .filter(
        (e) =>
          e.permissions.canView ||
          e.circle.kind === "association" ||
          e.circle.kind === "bit"
      )
      .map((e) => ({
        ...e.circle,
        ownerTitle: e.ownerTitle,
        isDirectOwner: e.isDirectOwner,
        isAncestorOwner: e.isAncestorOwner,
        isMember: e.isMember,
        mentoredRoleIds: e.mentoredRoleIds,
        permissions: e.permissions,
      })),
  });
}

export async function GET() {
  try {
    return await getProfile();
  } catch (error) {
    logSystemDatabaseError("Load profile", error);
    return jsonErr("اطلاعات حساب موقتاً در دسترس نیست.", 503);
  }
}
