import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  associationMemberships,
  bitMemberships,
  bits,
  users,
} from "@/db/schema";
import { getAuthedContextWithPerms, jsonErr, jsonOk } from "@/lib/api-helpers";
import { logAudit } from "@/lib/audit";

const UpdateMemberSchema = z.object({
  fullName: z.string().trim().min(2).max(80).optional(),
  associationRole: z.enum(["secretary", "core_member", "member"]).optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ userId: string }> }
) {
  const ctx = await getAuthedContextWithPerms();
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);
  if (!ctx.permissions.isSecretary) {
    return jsonErr("فقط دبیر انجمن می‌تواند اطلاعات یا نقش اعضا را ویرایش کند.", 403);
  }

  const { userId } = await context.params;
  const body = await req.json();
  const parsed = UpdateMemberSchema.safeParse(body);
  if (!parsed.success) {
    return jsonErr("مقادیر ارسالی معتبر نیست.", 400);
  }

  const [membership] = await db
    .select()
    .from(associationMemberships)
    .where(
      and(
        eq(associationMemberships.associationId, ctx.association.id),
        eq(associationMemberships.userId, userId)
      )
    );

  if (!membership) {
    return jsonErr("عضو مورد نظر در این انجمن یافت نشد.", 404);
  }

  if (
    parsed.data.associationRole &&
    parsed.data.associationRole !== "secretary" &&
    membership.role === "secretary"
  ) {
    const allSecretaries = await db
      .select({ id: associationMemberships.id })
      .from(associationMemberships)
      .where(
        and(
          eq(associationMemberships.associationId, ctx.association.id),
          eq(associationMemberships.role, "secretary")
        )
      );
    if (allSecretaries.length <= 1) {
      return jsonErr("انجمن باید حداقل یک دبیر فعال داشته باشد.", 400);
    }
  }

  if (parsed.data.fullName) {
    await db
      .update(users)
      .set({ fullName: parsed.data.fullName })
      .where(eq(users.id, userId));
  }

  if (parsed.data.associationRole) {
    await db
      .update(associationMemberships)
      .set({ role: parsed.data.associationRole })
      .where(eq(associationMemberships.id, membership.id));
  }

  await logAudit({
    associationId: ctx.association.id,
    actorId: ctx.user.id,
    entityType: "member",
    entityId: userId,
    action: "member.updated",
    metadata: {
      fullName: parsed.data.fullName,
      associationRole: parsed.data.associationRole,
    },
  });

  return jsonOk({ ok: true });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ userId: string }> }
) {
  const ctx = await getAuthedContextWithPerms();
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);
  if (!ctx.permissions.isSecretary) {
    return jsonErr("فقط دبیر انجمن می‌تواند اعضا را حذف کند.", 403);
  }

  const { userId } = await context.params;
  if (userId === ctx.user.id) {
    return jsonErr("نمی‌توانید حساب کاربری خودتان را از انجمن حذف کنید.", 400);
  }

  const [membership] = await db
    .select()
    .from(associationMemberships)
    .where(
      and(
        eq(associationMemberships.associationId, ctx.association.id),
        eq(associationMemberships.userId, userId)
      )
    );

  if (!membership) {
    return jsonErr("عضو مورد نظر در این انجمن یافت نشد.", 404);
  }

  if (membership.role === "secretary") {
    const allSecretaries = await db
      .select({ id: associationMemberships.id })
      .from(associationMemberships)
      .where(
        and(
          eq(associationMemberships.associationId, ctx.association.id),
          eq(associationMemberships.role, "secretary")
        )
      );
    if (allSecretaries.length <= 1) {
      return jsonErr("نمی‌توانید آخرین دبیر انجمن را حذف کنید.", 400);
    }
  }

  const assocBits = await db
    .select({ id: bits.id })
    .from(bits)
    .where(eq(bits.associationId, ctx.association.id));

  if (assocBits.length > 0) {
    await db.delete(bitMemberships).where(
      and(
        eq(bitMemberships.userId, userId),
        inArray(
          bitMemberships.bitId,
          assocBits.map((b) => b.id)
        )
      )
    );
  }

  await db
    .delete(associationMemberships)
    .where(eq(associationMemberships.id, membership.id));

  await logAudit({
    associationId: ctx.association.id,
    actorId: ctx.user.id,
    entityType: "member",
    entityId: userId,
    action: "member.removed",
  });

  return jsonOk({ ok: true });
}
