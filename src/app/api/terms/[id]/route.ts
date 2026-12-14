import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { terms } from "@/db/schema";
import { getAuthedContextWithPerms, jsonErr, jsonOk } from "@/lib/api-helpers";
import { logAudit } from "@/lib/audit";

const PatchTermSchema = z.object({
  isActive: z.boolean(),
});

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const ctx = await getAuthedContextWithPerms();
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);
  if (!ctx.permissions.canManageTerms) {
    return jsonErr("فقط دبیر انجمن می‌تواند وضعیت دوره را تغییر دهد.", 403);
  }

  const { id } = await params;
  const body = await req.json();
  const parsed = PatchTermSchema.safeParse(body);
  if (!parsed.success) return jsonErr("ورودی نامعتبر است.", 400);

  const [existing] = await db
    .select()
    .from(terms)
    .where(and(eq(terms.id, id), eq(terms.associationId, ctx.association.id)));
  if (!existing) return jsonErr("دوره یافت نشد.", 404);

  const now = new Date().toISOString();
  await db
    .update(terms)
    .set({
      isActive: parsed.data.isActive,
      endDate: parsed.data.isActive ? null : now,
    })
    .where(eq(terms.id, id));

  await logAudit({
    associationId: ctx.association.id,
    actorId: ctx.user.id,
    entityType: "term",
    entityId: id,
    action: parsed.data.isActive ? "term.reopened" : "term.archived",
    metadata: { name: existing.name },
  });

  return jsonOk({ ok: true });
}
