import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { bits } from "@/db/schema";
import { getAuthedContextWithPerms, jsonErr, jsonOk } from "@/lib/api-helpers";

const PatchBitSchema = z.object({
  name: z.string().trim().min(2).max(50).optional(),
  description: z.string().trim().max(300).optional(),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  isArchived: z.boolean().optional(),
});

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const ctx = await getAuthedContextWithPerms();
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);
  if (!ctx.permissions.canManageBits) {
    return jsonErr("فقط دبیر انجمن می‌تواند مشخصات بیت را ویرایش کند.", 403);
  }

  const { id } = await params;
  const body = await req.json();
  const parsed = PatchBitSchema.safeParse(body);
  if (!parsed.success) return jsonErr("مقادیر نامعتبر است.", 400);

  await db
    .update(bits)
    .set(parsed.data)
    .where(and(eq(bits.id, id), eq(bits.associationId, ctx.association.id)));

  return jsonOk({ ok: true });
}
