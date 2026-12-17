import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { aiSettings, bits, tags, tasks } from "@/db/schema";
import { getAuthedContextWithPerms, jsonErr, jsonOk } from "@/lib/api-helpers";
import { decomposeGoalToTasks } from "@/lib/ai-decomposer";

const DecomposeRequestSchema = z.object({
  goal: z.string().trim().min(6).max(1500),
  bitId: z.string().min(1),
  tagId: z.string().nullable().optional(),
  targetDeadline: z.string().nullable().optional(),
});

export async function POST(req: Request) {
  const ctx = await getAuthedContextWithPerms();
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);

  const body = await req.json();
  const parsed = DecomposeRequestSchema.safeParse(body);
  if (!parsed.success) {
    return jsonErr("لطفاً هدف یا مسئله را حداقل در چند کلمه شرح دهید.", 400);
  }

  if (!ctx.permissions.canCreateTaskInBit(parsed.data.bitId)) {
    return jsonErr("شما مجوز تولید تسک برای این بیت را ندارید.", 403);
  }

  const [bit] = await db
    .select()
    .from(bits)
    .where(
      and(
        eq(bits.id, parsed.data.bitId),
        eq(bits.associationId, ctx.association.id)
      )
    );
  if (!bit) return jsonErr("بیت یافت نشد.", 404);

  let tagName: string | undefined;
  if (parsed.data.tagId) {
    const [t] = await db
      .select()
      .from(tags)
      .where(
        and(
          eq(tags.id, parsed.data.tagId),
          eq(tags.associationId, ctx.association.id)
        )
      );
    tagName = t?.name;
  }

  const [assocBits, existingTasksRows, savedAi] = await Promise.all([
    db
      .select({ id: bits.id, name: bits.name, description: bits.description })
      .from(bits)
      .where(eq(bits.associationId, ctx.association.id)),
    db
      .select({ title: tasks.title })
      .from(tasks)
      .where(and(eq(tasks.associationId, ctx.association.id), isNull(tasks.deletedAt))),
    db
      .select()
      .from(aiSettings)
      .where(eq(aiSettings.associationId, ctx.association.id))
      .then((r) => r[0] ?? null),
  ]);

  const result = await decomposeGoalToTasks({
    goal: parsed.data.goal,
    bitName: bit.name,
    bitDescription: bit.description,
    associationName: ctx.association.name,
    associationDescription: ctx.association.description,
    allBits: assocBits,
    existingTaskTitles: existingTasksRows.map((t) => t.title),
    eventTagName: tagName,
    targetDeadline: parsed.data.targetDeadline ?? undefined,
    configOverride: savedAi?.apiKey
      ? {
          provider: savedAi.provider,
          apiKey: savedAi.apiKey,
          baseUrl: savedAi.baseUrl,
          model: savedAi.model,
        }
      : undefined,
  });

  return jsonOk(result);
}
