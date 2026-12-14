import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { inviteLinks } from "@/db/schema";
import { getAuthedContextWithPerms, jsonErr, jsonOk } from "@/lib/api-helpers";

const PatchInviteSchema = z.object({
  isActive: z.boolean(),
});

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const ctx = await getAuthedContextWithPerms();
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);
  if (!ctx.permissions.canManageInvites) {
    return jsonErr("عدم دسترسی.", 403);
  }

  const { id } = await params;
  const body = await req.json();
  const parsed = PatchInviteSchema.safeParse(body);
  if (!parsed.success) return jsonErr("ورودی نامعتبر.", 400);

  await db
    .update(inviteLinks)
    .set({ isActive: parsed.data.isActive })
    .where(and(eq(inviteLinks.id, id), eq(inviteLinks.associationId, ctx.association.id)));

  return jsonOk({ ok: true });
}
