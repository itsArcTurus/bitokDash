import { assertWritableCircle } from "./period";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { systemDb } from "@/db/system-db";
import {
  circleMemberships,
  circles,
  systemAudit,
  systemNotifications,
  systemUsers,
} from "@/db/system-schema";
import {
  collectDescendantCircleIds,
  getCirclePermissions,
} from "./system-permissions";

type TxOrDb = typeof systemDb | Parameters<Parameters<typeof systemDb.transaction>[0]>[0];

export async function recordNotification(
  executor: TxOrDb,
  input: {
    recipientId: string;
    circleId?: string | null;
    type: string;
    title: string;
    body?: string;
  }
) {
  await executor.insert(systemNotifications).values({
    id: crypto.randomUUID(),
    recipientId: input.recipientId,
    circleId: input.circleId ?? null,
    type: input.type,
    title: input.title,
    body: input.body ?? "",
    createdAt: new Date().toISOString(),
  });
}

/**
 * Per §11: An Owner can send notifications strictly within their own Circle
 * and its descendant circles (never to sibling or outside circles).
 */
export async function sendCircleNotification(input: {
  actorId: string;
  circleId: string;
  title: string;
  body?: string;
  includeDescendants?: boolean;
}) {
  const title = input.title.trim();
  if (!title) throw new Error("عنوان اعلان الزامی است.");

  await assertWritableCircle(input.circleId);
  const perms = await getCirclePermissions(input.actorId, input.circleId);
  if (!perms?.canSendCircleNotification) {
    throw new Error("مجوز ارسال اعلان در محدودهٔ این Circle را ندارید.");
  }

  const allCircles = await systemDb
    .select({ id: circles.id, parentId: circles.parentId, ownerId: circles.ownerId })
    .from(circles);

  const targetCircleIds = [input.circleId];
  if (input.includeDescendants !== false) {
    targetCircleIds.push(...collectDescendantCircleIds(input.circleId, allCircles));
  }

  const [memberRows, targetCircles] = await Promise.all([
    systemDb
      .select({ userId: circleMemberships.userId })
      .from(circleMemberships)
      .where(
        and(
          inArray(circleMemberships.circleId, targetCircleIds),
          isNull(circleMemberships.leftAt)
        )
      ),
    systemDb
      .select({ ownerId: circles.ownerId })
      .from(circles)
      .where(inArray(circles.id, targetCircleIds)),
  ]);

  const recipientIds = Array.from(
    new Set([
      ...memberRows.map((m) => m.userId),
      ...targetCircles.map((c) => c.ownerId),
    ])
  ).filter((id) => id !== input.actorId);

  if (recipientIds.length === 0) {
    return { sentCount: 0 };
  }

  const activeUsers = await systemDb
    .select({ id: systemUsers.id })
    .from(systemUsers)
    .where(and(inArray(systemUsers.id, recipientIds), eq(systemUsers.isActive, true)));

  const now = new Date().toISOString();
  await systemDb.transaction(async (tx) => {
    for (const user of activeUsers) {
      await tx.insert(systemNotifications).values({
        id: crypto.randomUUID(),
        recipientId: user.id,
        circleId: input.circleId,
        type: "circle_announcement",
        title,
        body: input.body?.trim() ?? "",
        createdAt: now,
      });
    }
    await tx.insert(systemAudit).values({
      id: crypto.randomUUID(),
      circleId: input.circleId,
      actorId: input.actorId,
      entityType: "notification",
      entityId: input.circleId,
      action: "notification.broadcast",
      afterJson: JSON.stringify({ title, sentCount: activeUsers.length }),
      createdAt: now,
    });
  });

  return { sentCount: activeUsers.length };
}

export async function listNotificationsForUser(
  actorId: string,
  opts?: { unreadOnly?: boolean; limit?: number }
) {
  const limit = Math.min(Math.max(opts?.limit ?? 50, 1), 100);
  const whereClause = opts?.unreadOnly
    ? and(eq(systemNotifications.recipientId, actorId), isNull(systemNotifications.readAt))
    : eq(systemNotifications.recipientId, actorId);

  return systemDb
    .select()
    .from(systemNotifications)
    .where(whereClause)
    .orderBy(desc(systemNotifications.createdAt))
    .limit(limit);
}

export async function markNotificationsRead(actorId: string, ids?: string[]) {
  const now = new Date().toISOString();
  if (ids && ids.length > 0) {
    await systemDb
      .update(systemNotifications)
      .set({ readAt: now })
      .where(
        and(
          eq(systemNotifications.recipientId, actorId),
          inArray(systemNotifications.id, ids),
          isNull(systemNotifications.readAt)
        )
      );
    return;
  }

  await systemDb
    .update(systemNotifications)
    .set({ readAt: now })
    .where(
      and(
        eq(systemNotifications.recipientId, actorId),
        isNull(systemNotifications.readAt)
      )
    );
}

/**
 * Per §12: Owner and ancestor Owners can inspect member/owner change logs & activity audit.
 */
export async function getCircleAuditLogs(input: {
  actorId: string;
  circleId: string;
  includeDescendants?: boolean;
  limit?: number;
}) {
  const perms = await getCirclePermissions(input.actorId, input.circleId);
  if (!perms?.canManageCircle) {
    throw new Error("مجوز مشاهدهٔ تاریخچهٔ تغییرات این Circle را ندارید.");
  }

  const targetIds = [input.circleId];
  if (input.includeDescendants) {
    const allCircles = await systemDb
      .select({ id: circles.id, parentId: circles.parentId })
      .from(circles);
    targetIds.push(...collectDescendantCircleIds(input.circleId, allCircles));
  }

  const limit = Math.min(Math.max(input.limit ?? 100, 1), 200);
  return systemDb
    .select({
      id: systemAudit.id,
      circleId: systemAudit.circleId,
      actorId: systemAudit.actorId,
      actorName: systemUsers.fullName,
      entityType: systemAudit.entityType,
      entityId: systemAudit.entityId,
      action: systemAudit.action,
      beforeJson: systemAudit.beforeJson,
      afterJson: systemAudit.afterJson,
      createdAt: systemAudit.createdAt,
    })
    .from(systemAudit)
    .innerJoin(systemUsers, eq(systemUsers.id, systemAudit.actorId))
    .where(inArray(systemAudit.circleId, targetIds))
    .orderBy(desc(systemAudit.createdAt))
    .limit(limit);
}
