import { and, desc, eq, ne, or } from "drizzle-orm";
import { db } from "@/db";
import { associationMemberships, directMessages, users } from "@/db/schema";
import { getAuthedContextWithPerms, jsonErr, jsonOk } from "@/lib/api-helpers";

export async function GET() {
  const ctx = await getAuthedContextWithPerms();
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);

  const peers = await db
    .select({
      id: users.id,
      username: users.username,
      fullName: users.fullName,
      avatarColor: users.avatarColor,
      associationRole: associationMemberships.role,
    })
    .from(associationMemberships)
    .innerJoin(users, eq(users.id, associationMemberships.userId))
    .where(
      and(
        eq(associationMemberships.associationId, ctx.association.id),
        ne(users.id, ctx.user.id)
      )
    );

  const recentMessages = await db
    .select()
    .from(directMessages)
    .where(
      and(
        eq(directMessages.associationId, ctx.association.id),
        or(
          eq(directMessages.senderId, ctx.user.id),
          eq(directMessages.recipientId, ctx.user.id)
        )
      )
    )
    .orderBy(desc(directMessages.createdAt));

  const lastByPeer = new Map<
    string,
    { content: string; createdAt: string; fromMe: boolean }
  >();
  const unreadByPeer = new Map<string, number>();

  for (const m of recentMessages) {
    const peerId = m.senderId === ctx.user.id ? m.recipientId : m.senderId;
    if (!lastByPeer.has(peerId)) {
      lastByPeer.set(peerId, {
        content: m.content,
        createdAt: m.createdAt,
        fromMe: m.senderId === ctx.user.id,
      });
    }
    if (m.recipientId === ctx.user.id && !m.isRead) {
      unreadByPeer.set(peerId, (unreadByPeer.get(peerId) ?? 0) + 1);
    }
  }

  let totalUnread = 0;
  const conversations = peers
    .map((p) => {
      const unreadCount = unreadByPeer.get(p.id) ?? 0;
      totalUnread += unreadCount;
      const last = lastByPeer.get(p.id) ?? null;
      return {
        peer: p,
        unreadCount,
        lastMessage: last,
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

  return jsonOk({ conversations, totalUnread });
}
