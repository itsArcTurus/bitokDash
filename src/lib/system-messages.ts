import { and, asc, desc, eq, ne, or } from "drizzle-orm";
import { systemDb } from "@/db/system-db";
import { systemDirectMessages, systemUsers } from "@/db/system-schema";

export async function listConversationsForUser(actorId: string) {
  const [peers, recentMessages] = await Promise.all([
    systemDb
      .select({
        id: systemUsers.id,
        username: systemUsers.username,
        fullName: systemUsers.fullName,
      })
      .from(systemUsers)
      .where(and(eq(systemUsers.isActive, true), ne(systemUsers.id, actorId))),
    systemDb
      .select()
      .from(systemDirectMessages)
      .where(
        or(
          eq(systemDirectMessages.senderId, actorId),
          eq(systemDirectMessages.recipientId, actorId)
        )
      )
      .orderBy(desc(systemDirectMessages.createdAt)),
  ]);

  const lastByPeer = new Map<
    string,
    { content: string; createdAt: string; fromMe: boolean }
  >();
  const unreadByPeer = new Map<string, number>();

  for (const m of recentMessages) {
    const peerId = m.senderId === actorId ? m.recipientId : m.senderId;
    if (!lastByPeer.has(peerId)) {
      lastByPeer.set(peerId, {
        content: m.content,
        createdAt: m.createdAt,
        fromMe: m.senderId === actorId,
      });
    }
    if (m.recipientId === actorId && !m.isRead) {
      unreadByPeer.set(peerId, (unreadByPeer.get(peerId) ?? 0) + 1);
    }
  }

  let totalUnread = 0;
  const conversations = peers
    .map((p) => {
      const unreadCount = unreadByPeer.get(p.id) ?? 0;
      totalUnread += unreadCount;
      const lastMessage = lastByPeer.get(p.id) ?? null;
      return {
        peer: p,
        unreadCount,
        lastMessage,
      };
    })
    .sort((a, b) => {
      if (a.unreadCount !== b.unreadCount) return b.unreadCount - a.unreadCount;
      if (a.lastMessage && b.lastMessage) {
        return b.lastMessage.createdAt.localeCompare(a.lastMessage.createdAt);
      }
      if (a.lastMessage) return -1;
      if (b.lastMessage) return 1;
      return a.peer.fullName.localeCompare(b.peer.fullName, "fa");
    });

  return { conversations, totalUnread };
}

export async function getThreadWithPeer(actorId: string, peerId: string) {
  if (peerId === actorId) {
    throw new Error("امکان گفتگو با خودتان وجود ندارد.");
  }

  const [peer] = await systemDb
    .select({
      id: systemUsers.id,
      username: systemUsers.username,
      fullName: systemUsers.fullName,
    })
    .from(systemUsers)
    .where(and(eq(systemUsers.id, peerId), eq(systemUsers.isActive, true)));

  if (!peer) {
    throw new Error("کاربر مورد نظر یافت نشد.");
  }

  await systemDb
    .update(systemDirectMessages)
    .set({ isRead: true })
    .where(
      and(
        eq(systemDirectMessages.senderId, peerId),
        eq(systemDirectMessages.recipientId, actorId),
        eq(systemDirectMessages.isRead, false)
      )
    );

  const thread = await systemDb
    .select()
    .from(systemDirectMessages)
    .where(
      or(
        and(
          eq(systemDirectMessages.senderId, actorId),
          eq(systemDirectMessages.recipientId, peerId)
        ),
        and(
          eq(systemDirectMessages.senderId, peerId),
          eq(systemDirectMessages.recipientId, actorId)
        )
      )
    )
    .orderBy(asc(systemDirectMessages.createdAt));

  return {
    peer,
    messages: thread.slice(-100),
  };
}

export async function sendDirectMessage(input: {
  actorId: string;
  peerId: string;
  content: string;
}) {
  const content = input.content.trim();
  if (!content) throw new Error("متن پیام نمی‌تواند خالی باشد.");
  if (input.peerId === input.actorId) {
    throw new Error("امکان ارسال پیام به خودتان وجود ندارد.");
  }

  const [peer] = await systemDb
    .select({ id: systemUsers.id })
    .from(systemUsers)
    .where(and(eq(systemUsers.id, input.peerId), eq(systemUsers.isActive, true)));

  if (!peer) {
    throw new Error("کاربر مورد نظر یافت نشد.");
  }

  const message = {
    id: crypto.randomUUID(),
    senderId: input.actorId,
    recipientId: input.peerId,
    content,
    isRead: false,
    createdAt: new Date().toISOString(),
  };

  await systemDb.insert(systemDirectMessages).values(message);
  return message;
}
