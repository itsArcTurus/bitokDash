import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { tasks, terms } from "@/db/schema";
import { getAuthedContextWithPerms, jsonErr, jsonOk } from "@/lib/api-helpers";
import { logAudit } from "@/lib/audit";

const CreateTermSchema = z.object({
  name: z.string().trim().min(2).max(60),
  carryOverOpenTasks: z.boolean().optional().default(true),
});

export async function GET() {
  const ctx = await getAuthedContextWithPerms();
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);
  return jsonOk({ terms: ctx.terms, activeTerm: ctx.activeTerm });
}

export async function POST(req: Request) {
  const ctx = await getAuthedContextWithPerms();
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);
  if (!ctx.permissions.canManageTerms) {
    return jsonErr("فقط دبیر انجمن می‌تواند دوره جدید ایجاد کند.", 403);
  }

  const body = await req.json();
  const parsed = CreateTermSchema.safeParse(body);
  if (!parsed.success) return jsonErr("نام دوره معتبر نیست.", 400);

  const now = new Date().toISOString();
  const newTermId = crypto.randomUUID();

  const [prevActive] = await db
    .select()
    .from(terms)
    .where(and(eq(terms.associationId, ctx.association.id), eq(terms.isActive, true)))
    .orderBy(desc(terms.createdAt));

  if (prevActive) {
    await db
      .update(terms)
      .set({ isActive: false, endDate: now })
      .where(eq(terms.id, prevActive.id));
  }

  await db.insert(terms).values({
    id: newTermId,
    associationId: ctx.association.id,
    name: parsed.data.name,
    startDate: now,
    endDate: null,
    isActive: true,
    createdAt: now,
  });

  let carriedCount = 0;
  if (parsed.data.carryOverOpenTasks && prevActive) {
    const openTasks = await db
      .select({ id: tasks.id })
      .from(tasks)
      .where(
        and(
          eq(tasks.associationId, ctx.association.id),
          eq(tasks.termId, prevActive.id),
          isNull(tasks.deletedAt),
          inArray(tasks.status, ["in_progress", "pause_requested", "blocked"])
        )
      );
    carriedCount = openTasks.length;
    if (carriedCount > 0) {
      await db
        .update(tasks)
        .set({ termId: newTermId, updatedAt: now })
        .where(
          inArray(
            tasks.id,
            openTasks.map((t) => t.id)
          )
        );
    }
  }

  await logAudit({
    associationId: ctx.association.id,
    actorId: ctx.user.id,
    entityType: "term",
    entityId: newTermId,
    action: "term.created",
    metadata: { name: parsed.data.name, carriedCount },
  });

  return jsonOk({ id: newTermId, name: parsed.data.name, carriedCount }, 201);
}
