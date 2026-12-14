import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { inviteLinks } from "@/db/schema";
import { getAuthedContextWithPerms, jsonErr, jsonOk } from "@/lib/api-helpers";
import { logAudit } from "@/lib/audit";

const CreateInviteSchema = z.object({
  label: z.string().trim().min(2).max(80),
  bitId: z.string().nullable().optional(),
  bitRole: z.enum(["coordinator", "member", "mentor"]).nullable().optional(),
  maxUses: z.number().int().min(1).max(200).nullable().optional(),
  expiresInDays: z.number().int().min(1).max(365).nullable().optional(),
});

export async function GET() {
  const ctx = await getAuthedContextWithPerms();
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);
  if (!ctx.permissions.canManageInvites) {
    return jsonErr("فقط دبیر انجمن به لینک‌های دعوت دسترسی دارد.", 403);
  }

  const list = await db
    .select()
    .from(inviteLinks)
    .where(eq(inviteLinks.associationId, ctx.association.id))
    .orderBy(desc(inviteLinks.createdAt));

  return jsonOk({ invites: list });
}

export async function POST(req: Request) {
  const ctx = await getAuthedContextWithPerms();
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);
  if (!ctx.permissions.canManageInvites) {
    return jsonErr("فقط دبیر انجمن می‌تواند لینک دعوت بسازد.", 403);
  }

  const body = await req.json();
  const parsed = CreateInviteSchema.safeParse(body);
  if (!parsed.success) return jsonErr("اطلاعات لینک دعوت معتبر نیست.", 400);

  const now = new Date();
  const expiresAt = parsed.data.expiresInDays
    ? new Date(
        now.getTime() + parsed.data.expiresInDays * 24 * 60 * 60 * 1000
      ).toISOString()
    : null;

  const id = crypto.randomUUID();
  const token = `${ctx.association.slug}-${Math.random().toString(36).slice(2, 8)}`;

  await db.insert(inviteLinks).values({
    id,
    associationId: ctx.association.id,
    token,
    label: parsed.data.label,
    bitId: parsed.data.bitId || null,
    bitRole: parsed.data.bitId ? parsed.data.bitRole || "member" : null,
    createdById: ctx.user.id,
    expiresAt,
    maxUses: parsed.data.maxUses ?? null,
    usedCount: 0,
    isActive: true,
    createdAt: now.toISOString(),
  });

  await logAudit({
    associationId: ctx.association.id,
    actorId: ctx.user.id,
    entityType: "invite",
    entityId: id,
    action: "invite.created",
    metadata: { label: parsed.data.label, token },
  });

  return jsonOk({ id, token }, 201);
}
