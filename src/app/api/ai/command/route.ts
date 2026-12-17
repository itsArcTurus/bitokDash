import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  aiSettings,
  associationMemberships,
  bits,
  tags,
  users,
} from "@/db/schema";
import { routeAiCommand } from "@/lib/ai/command-router";
import type { AiCommandResponse } from "@/lib/ai/types";
import { getAuthedContextWithPerms, jsonErr, jsonOk } from "@/lib/api-helpers";

export type { AiCommandResponse };

const CommandRequestSchema = z.object({
  query: z.string().trim().min(2).max(1000),
});

export async function POST(req: Request) {
  const ctx = await getAuthedContextWithPerms();
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonErr("دستور واردشده معتبر نیست.", 400);
  }

  const parsed = CommandRequestSchema.safeParse(body);
  if (!parsed.success) return jsonErr("دستور واردشده معتبر نیست.", 400);

  const [assocBits, assocMembers, assocTags, savedAi] = await Promise.all([
    db
      .select({
        id: bits.id,
        name: bits.name,
        description: bits.description,
      })
      .from(bits)
      .where(
        and(eq(bits.associationId, ctx.association.id), eq(bits.isArchived, false))
      ),
    db
      .select({ id: users.id, fullName: users.fullName })
      .from(associationMemberships)
      .innerJoin(users, eq(users.id, associationMemberships.userId))
      .where(eq(associationMemberships.associationId, ctx.association.id)),
    db
      .select({ id: tags.id, name: tags.name })
      .from(tags)
      .where(eq(tags.associationId, ctx.association.id)),
    db
      .select()
      .from(aiSettings)
      .where(eq(aiSettings.associationId, ctx.association.id))
      .then((rows) => rows[0] ?? null)
      .catch(() => null),
  ]);

  const result = await routeAiCommand({
    query: parsed.data.query,
    bits: assocBits,
    members: assocMembers,
    tags: assocTags,
    configOverride: savedAi?.apiKey?.trim()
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
