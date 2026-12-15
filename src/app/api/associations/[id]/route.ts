import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { associationMemberships, associations } from "@/db/schema";
import { getAuthedContextWithPerms, jsonErr, jsonOk } from "@/lib/api-helpers";
import { logAudit } from "@/lib/audit";

const UpdateAssociationSchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(500).optional().default(""),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await getAuthedContextWithPerms();
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);

  const { id } = await context.params;

  const [membership] = await db
    .select()
    .from(associationMemberships)
    .where(
      and(
        eq(associationMemberships.associationId, id),
        eq(associationMemberships.userId, ctx.user.id)
      )
    );

  if (!membership || membership.role !== "secretary") {
    return jsonErr("فقط دبیر انجمن می‌تواند اطلاعات انجمن را ویرایش کند.", 403);
  }

  const body = await req.json();
  const parsed = UpdateAssociationSchema.safeParse(body);
  if (!parsed.success) {
    return jsonErr("نام انجمن باید حداقل ۲ کاراکتر باشد.", 400);
  }

  await db
    .update(associations)
    .set({
      name: parsed.data.name,
      description: parsed.data.description,
    })
    .where(eq(associations.id, id));

  await logAudit({
    associationId: id,
    actorId: ctx.user.id,
    entityType: "association",
    entityId: id,
    action: "association.updated",
    metadata: { name: parsed.data.name },
  });

  const [updated] = await db
    .select()
    .from(associations)
    .where(eq(associations.id, id));

  return jsonOk({ association: updated });
}
