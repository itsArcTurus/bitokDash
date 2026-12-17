import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { aiSettings, bits } from "@/db/schema";
import { getAuthedContextWithPerms, jsonErr, jsonOk } from "@/lib/api-helpers";
import { decomposeGoalToTasks } from "@/lib/ai-decomposer";
import { buildDecomposeContextFromDb } from "@/lib/ai/context-builder";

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

  const [groundedContext, savedAi] = await Promise.all([
    buildDecomposeContextFromDb({
      associationId: ctx.association.id,
      associationName: ctx.association.name,
      associationDescription: ctx.association.description,
      termId: ctx.activeTerm?.id ?? null,
      permissions: ctx.permissions,
      bit: {
        id: bit.id,
        name: bit.name,
        description: bit.description,
      },
      tagId: parsed.data.tagId ?? null,
      targetDeadline: parsed.data.targetDeadline ?? null,
    }),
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
    eventTagName: groundedContext.eventTagName,
    targetDeadline: parsed.data.targetDeadline ?? undefined,
    groundedContext,
    isSecretary: ctx.permissions.isSecretary,
    coordinatedBitIds: ctx.permissions.coordinatedBitIds,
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
