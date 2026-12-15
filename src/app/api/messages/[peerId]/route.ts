import crypto from "node:crypto";
import { and, asc, eq, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { associationMemberships, directMessages, users } from "@/db/schema";
import { getAuthedContextWithPerms, jsonErr, jsonOk } from "@/lib/api-helpers";

const SendMessageSchema = z.object({
  content: z.string().trim().min(1).max(2000),
});

async function assertPeerInAssociation(associationId: string, peerId: string) {
  const [peer] = await db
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
        eq(associationMemberships.associationId, associationId),
        eq(associationMemberships.userId, peerId)
      )
    );
  return peer ?? null;
}

export async function GET(
  _req: Request,
  context: { params: Promise<{ peerId: string }> }
) {
  const ctx = await getAuthedContextWithPerms();
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);

  const { peerId } = await context.params;
  if (peerId === ctx.user.id) {
    return jsonErr("امکان گفتگو با خودتان وجود ندارد.", 400);
  }

  const peer = await assertPeerInAssociation(ctx.association.id, peerId);
  if (!peer) {
    return jsonErr("کاربر مورد نظر در این انجمن یافت نشد.", 404);
  }

  // Mark incoming messages from this peer as read
  await db
    .update(directMessages)
    .set({ isRead: true })
    .where(
      and(
        eq(directMessages.associationId, ctx.association.id),
        eq(directMessages.senderId, peerId),
        eq(directMessages.recipientId, ctx.user.id),
        eq(directMessages.isRead, false)
      )
    );

  const thread = await db
    .select()
    .from(directMessages)
    .where(
      and(
        eq(directMessages.associationId, ctx.association.id),
        or(
          and(
            eq(directMessages.senderId, ctx.user.id),
            eq(directMessages.recipientId, peerId)
          ),
          and(
            eq(directMessages.senderId, peerId),
            eq(directMessages.recipientId, ctx.user.id)
          )
        )
      )
    )
    .orderBy(asc(directMessages.createdAt));

  return jsonOk({
    peer,
    messages: thread.slice(-100),
  });
}

export async function POST(
  req: Request,
  context: { params: Promise<{ peerId: string }> }
) {
  const ctx = await getAuthedContextWithPerms();
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);

  const { peerId } = await context.params;
  if (peerId === ctx.user.id) {
    return jsonErr("امکان ارسال پیام به خودتان وجود ندارد.", 400);
  }

  const peer = await assertPeerInAssociation(ctx.association.id, peerId);
  if (!peer) {
    return jsonErr("کاربر مورد نظر در این انجمن یافت نشد.", 404);
  }

  const body = await req.json();
  const parsed = SendMessageSchema.safeParse(body);
  if (!parsed.success) {
    return jsonErr("متن پیام نمی‌تواند خالی باشد.", 400);
  }

  const now = new Date().toISOString();
  const msg = {
    id: crypto.randomUUID(),
    associationId: ctx.association.id,
    senderId: ctx.user.id,
    recipientId: peerId,
    content: parsed.data.content,
    isRead: false,
    createdAt: now,
  };

  await db.insert(directMessages).values(msg);

  return jsonOk({ message: msg }, 201);
}
