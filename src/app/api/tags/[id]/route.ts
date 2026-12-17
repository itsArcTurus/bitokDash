import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { tagMembers, tagMentors, tags } from "@/db/schema";
import { getAuthedContextWithPerms, jsonErr, jsonOk } from "@/lib/api-helpers";
import { logAudit } from "@/lib/audit";

const UpdateTagSchema = z.object({
  mentorIds: z.array(z.string()).optional(),
  memberIds: z.array(z.string()).optional(),
  name: z.string().trim().min(2).max(50).optional(),
  description: z.string().trim().max(240).optional(),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  targetDate: z.string().nullable().optional(),
});

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const ctx = await getAuthedContextWithPerms();
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);

  const { id } = await params;
  const [tag] = await db
    .select()
    .from(tags)
    .where(and(eq(tags.id, id), eq(tags.associationId, ctx.association.id)));

  if (!tag) return jsonErr("تگ یافت نشد.", 404);

  const body = await req.json();
  const parsed = UpdateTagSchema.safeParse(body);
  if (!parsed.success) return jsonErr("مقادیر ارسالی معتبر نیست.", 400);

  const isTagAdmin = ctx.permissions.canManageTags(tag.bitId);
  const isTeamManager = ctx.permissions.canManageTagTeam(id, tag.bitId);

  if (!isTagAdmin && !isTeamManager) {
    return jsonErr("عدم دسترسی به ویرایش این زیربخش یا تیم آن.", 403);
  }

  const wantsAdminChanges =
    parsed.data.mentorIds !== undefined ||
    parsed.data.name !== undefined ||
    parsed.data.description !== undefined ||
    parsed.data.color !== undefined ||
    parsed.data.targetDate !== undefined;

  if (wantsAdminChanges && !isTagAdmin) {
    return jsonErr(
      "فقط دبیر یا کوردینیتور بیت می‌تواند مشخصات یا منتورهای این زیربخش را تغییر دهد.",
      403
    );
  }

  const updateFields: Partial<typeof tags.$inferInsert> = {};
  if (parsed.data.name !== undefined) updateFields.name = parsed.data.name;
  if (parsed.data.description !== undefined)
    updateFields.description = parsed.data.description;
  if (parsed.data.color !== undefined) updateFields.color = parsed.data.color;
  if (parsed.data.targetDate !== undefined)
    updateFields.targetDate = parsed.data.targetDate;

  if (Object.keys(updateFields).length > 0) {
    await db.update(tags).set(updateFields).where(eq(tags.id, id));
  }

  if (parsed.data.mentorIds !== undefined) {
    await db.delete(tagMentors).where(eq(tagMentors.tagId, id));
    const uniqueMentorIds = Array.from(
      new Set(parsed.data.mentorIds.filter(Boolean))
    );
    if (uniqueMentorIds.length > 0) {
      const now = new Date().toISOString();
      await db.insert(tagMentors).values(
        uniqueMentorIds.map((userId) => ({
          tagId: id,
          userId,
          assignedAt: now,
        }))
      );
    }
  }

  if (parsed.data.memberIds !== undefined) {
    await db.delete(tagMembers).where(eq(tagMembers.tagId, id));
    const uniqueMemberIds = Array.from(
      new Set(parsed.data.memberIds.filter(Boolean))
    );
    if (uniqueMemberIds.length > 0) {
      const now = new Date().toISOString();
      await db.insert(tagMembers).values(
        uniqueMemberIds.map((userId) => ({
          tagId: id,
          userId,
          addedAt: now,
        }))
      );
    }
  }

  await logAudit({
    associationId: ctx.association.id,
    actorId: ctx.user.id,
    entityType: "tag",
    entityId: id,
    action: "tag.updated",
    metadata: {
      mentorIds: parsed.data.mentorIds,
      memberIds: parsed.data.memberIds,
      name: parsed.data.name,
    },
  });

  return jsonOk({ ok: true });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const ctx = await getAuthedContextWithPerms();
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);

  const { id } = await params;
  const [tag] = await db
    .select()
    .from(tags)
    .where(and(eq(tags.id, id), eq(tags.associationId, ctx.association.id)));

  if (!tag) return jsonErr("تگ یافت نشد.", 404);
  if (!ctx.permissions.canManageTags(tag.bitId)) {
    return jsonErr("عدم دسترسی به حذف این تگ.", 403);
  }

  await db.delete(tags).where(eq(tags.id, id));
  return jsonOk({ ok: true });
}
