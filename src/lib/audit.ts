import { db } from "@/db";
import { auditLogs, notifications } from "@/db/schema";
import type { NotificationType } from "./constants";

export async function logAudit(input: {
  associationId: string;
  actorId: string;
  entityType: string;
  entityId: string;
  action: string;
  metadata?: Record<string, unknown>;
}) {
  await db.insert(auditLogs).values({
    id: crypto.randomUUID(),
    associationId: input.associationId,
    actorId: input.actorId,
    entityType: input.entityType,
    entityId: input.entityId,
    action: input.action,
    metadataJson: JSON.stringify(input.metadata ?? {}),
    createdAt: new Date().toISOString(),
  });
}

export async function createNotification(input: {
  associationId: string;
  userId: string;
  type: NotificationType;
  taskId?: string | null;
  title: string;
  body: string;
}) {
  await db.insert(notifications).values({
    id: crypto.randomUUID(),
    associationId: input.associationId,
    userId: input.userId,
    type: input.type,
    taskId: input.taskId ?? null,
    title: input.title,
    body: input.body,
    isRead: false,
    createdAt: new Date().toISOString(),
  });
}
