import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { associationMemberships, bitMemberships, bits } from "@/db/schema";
import { getAuthedContextWithPerms, jsonErr, jsonOk } from "@/lib/api-helpers";
import { logAudit } from "@/lib/audit";

const UpsertMemberSchema = z.object({
  userId: z.string().min(1),
  role: z.enum(["coordinator", "member", "mentor"]),
});

const RemoveMemberSchema = z.object({
  userId: z.string().min(1),
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const ctx = await getAuthedContextWithPerms();
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);

  const { id: bitId } = await params;
  if (!ctx.permissions.canManageBitMembers(bitId)) {
    return jsonErr("عدم دسترسی به مدیریت اعضای این بیت.", 403);
  }

  const [bit] = await db
    .select()
    .from(bits)
    .where(and(eq(bits.id, bitId), eq(bits.associationId, ctx.association.id)));
  if (!bit) return jsonErr("بیت یافت نشد.", 404);

  const body = await req.json();
  const parsed = UpsertMemberSchema.safeParse(body);
  if (!parsed.success) return jsonErr("اطلاعات عضویت نامعتبر است.", 400);

  // Only Secretary can promote/assign Coordinator role
  if (parsed.data.role === "coordinator" && !ctx.permissions.isSecretary) {
    return jsonErr("فقط دبیر انجمن می‌تواند نقش کوردینیتور تعیین کند.", 403);
  }

  const [assocMember] = await db
    .select()
    .from(associationMemberships)
    .where(
      and(
        eq(associationMemberships.associationId, ctx.association.id),
        eq(associationMemberships.userId, parsed.data.userId)
      )
    );
  if (!assocMember) {
    return jsonErr("کاربر مورد نظر عضو این انجمن نیست.", 400);
  }

  const [existing] = await db
    .select()
    .from(bitMemberships)
    .where(
      and(
        eq(bitMemberships.bitId, bitId),
        eq(bitMemberships.userId, parsed.data.userId)
      )
    );

  if (existing) {
    await db
      .update(bitMemberships)
      .set({ role: parsed.data.role })
      .where(eq(bitMemberships.id, existing.id));
  } else {
    await db.insert(bitMemberships).values({
      id: crypto.randomUUID(),
      bitId,
      userId: parsed.data.userId,
      role: parsed.data.role,
      joinedAt: new Date().toISOString(),
    });
  }

  await logAudit({
    associationId: ctx.association.id,
    actorId: ctx.user.id,
    entityType: "bit_membership",
    entityId: `${bitId}:${parsed.data.userId}`,
    action: "bit_member.updated",
    metadata: { bitName: bit.name, userId: parsed.data.userId, role: parsed.data.role },
  });

  return jsonOk({ ok: true });
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const ctx = await getAuthedContextWithPerms();
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);

  const { id: bitId } = await params;
  if (!ctx.permissions.canManageBitMembers(bitId)) {
    return jsonErr("عدم دسترسی.", 403);
  }

  const body = await req.json();
  const parsed = RemoveMemberSchema.safeParse(body);
  if (!parsed.success) return jsonErr("شناسه کاربر نامعتبر است.", 400);

  await db
    .delete(bitMemberships)
    .where(
      and(
        eq(bitMemberships.bitId, bitId),
        eq(bitMemberships.userId, parsed.data.userId)
      )
    );

  return jsonOk({ ok: true });
}
