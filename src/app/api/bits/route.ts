import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { bitMemberships, bits, tasks, users } from "@/db/schema";
import { getAuthedContextWithPerms, jsonErr, jsonOk } from "@/lib/api-helpers";
import { logAudit } from "@/lib/audit";
import { formatRelativeJalali } from "@/lib/jalali";

const CreateBitSchema = z.object({
  name: z.string().trim().min(2).max(50),
  description: z.string().trim().max(300).optional().default(""),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional().default("#254EDB"),
  icon: z.string().trim().min(1).max(30).optional().default("Layers"),
});

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const ctx = await getAuthedContextWithPerms(searchParams.get("termId"));
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);

  const assocBits = await db
    .select()
    .from(bits)
    .where(eq(bits.associationId, ctx.association.id));

  const memberships = await db
    .select({
      id: bitMemberships.id,
      bitId: bitMemberships.bitId,
      userId: bitMemberships.userId,
      role: bitMemberships.role,
      fullName: users.fullName,
      username: users.username,
      avatarColor: users.avatarColor,
    })
    .from(bitMemberships)
    .innerJoin(bits, eq(bits.id, bitMemberships.bitId))
    .innerJoin(users, eq(users.id, bitMemberships.userId))
    .where(eq(bits.associationId, ctx.association.id));

  const termTasks = ctx.activeTerm
    ? await db
        .select()
        .from(tasks)
        .where(
          and(
            eq(tasks.associationId, ctx.association.id),
            eq(tasks.termId, ctx.activeTerm.id),
            isNull(tasks.deletedAt)
          )
        )
    : [];

  const now = new Date();
  const result = assocBits.map((bit) => {
    const bt = termTasks.filter((t) => t.bitId === bit.id);
    const completed = bt.filter((t) => t.status === "completed").length;
    const cancelled = bt.filter((t) => t.status === "cancelled").length;
    const active = bt.filter(
      (t) =>
        t.status === "in_progress" ||
        t.status === "pause_requested" ||
        t.status === "blocked"
    );
    const overdue = active.filter(
      (t) => formatRelativeJalali(t.deadline, now).isOverdue
    ).length;
    const denominator = Math.max(1, bt.length - cancelled);

    return {
      ...bit,
      members: memberships.filter((m) => m.bitId === bit.id),
      stats: {
        total: bt.length,
        completed,
        active: active.length,
        blocked: bt.filter((t) => t.status === "blocked").length,
        pauseRequested: bt.filter((t) => t.status === "pause_requested").length,
        overdue,
        completionRate:
          bt.length - cancelled === 0
            ? 0
            : Math.round((completed / denominator) * 100),
      },
    };
  });

  return jsonOk({ bits: result });
}

export async function POST(req: Request) {
  const ctx = await getAuthedContextWithPerms();
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);
  if (!ctx.permissions.canManageBits) {
    return jsonErr("فقط دبیر انجمن می‌تواند بیت جدید بسازد.", 403);
  }

  const body = await req.json();
  const parsed = CreateBitSchema.safeParse(body);
  if (!parsed.success) return jsonErr("اطلاعات بیت معتبر نیست.", 400);

  const id = crypto.randomUUID();
  const rawSlug = parsed.data.name
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, "-")
    .replace(/(^-|-$)/g, "");
  const slug = `${rawSlug || "bit"}-${Date.now().toString(36).slice(-4)}`;

  await db.insert(bits).values({
    id,
    associationId: ctx.association.id,
    name: parsed.data.name,
    slug,
    description: parsed.data.description,
    color: parsed.data.color,
    icon: parsed.data.icon,
    isArchived: false,
    createdAt: new Date().toISOString(),
  });

  await logAudit({
    associationId: ctx.association.id,
    actorId: ctx.user.id,
    entityType: "bit",
    entityId: id,
    action: "bit.created",
    metadata: { name: parsed.data.name },
  });

  return jsonOk({ id, slug, name: parsed.data.name }, 201);
}
