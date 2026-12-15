import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { aiSettings } from "@/db/schema";
import { getAuthedContextWithPerms, jsonErr, jsonOk } from "@/lib/api-helpers";
import { logAudit } from "@/lib/audit";

const SaveAiSettingsSchema = z.object({
  provider: z.enum(["gemini", "openai"]),
  apiKey: z.string().trim().max(300).optional(),
  clearKey: z.boolean().optional(),
  baseUrl: z.string().trim().max(300).optional().default(""),
  model: z.string().trim().max(120).optional().default(""),
});

function maskKey(key: string): string {
  if (!key) return "";
  if (key.length <= 8) return "••••••••";
  return `${key.slice(0, 4)}••••••${key.slice(-4)}`;
}

export async function GET() {
  const ctx = await getAuthedContextWithPerms();
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);
  if (!ctx.permissions.isSecretary) {
    return jsonErr("فقط دبیر انجمن به تنظیمات کلید API هوش مصنوعی دسترسی دارد.", 403);
  }

  const [row] = await db
    .select()
    .from(aiSettings)
    .where(eq(aiSettings.associationId, ctx.association.id));

  const envHasKey = Boolean(
    process.env.GEMINI_API_KEY?.trim() || process.env.AI_API_KEY?.trim()
  );

  return jsonOk({
    provider: row?.provider ?? (process.env.AI_PROVIDER === "openai" ? "openai" : "gemini"),
    baseUrl: row?.baseUrl ?? "",
    model: row?.model ?? "",
    hasDbKey: Boolean(row?.apiKey),
    maskedKey: row?.apiKey ? maskKey(row.apiKey) : "",
    hasEnvKey: envHasKey,
    updatedAt: row?.updatedAt ?? null,
  });
}

export async function PUT(req: Request) {
  const ctx = await getAuthedContextWithPerms();
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);
  if (!ctx.permissions.isSecretary) {
    return jsonErr("فقط دبیر انجمن می‌تواند کلید API هوش مصنوعی را تغییر دهد.", 403);
  }

  const body = await req.json();
  const parsed = SaveAiSettingsSchema.safeParse(body);
  if (!parsed.success) return jsonErr("مقادیر تنظیمات هوش مصنوعی معتبر نیست.", 400);

  const [existing] = await db
    .select()
    .from(aiSettings)
    .where(eq(aiSettings.associationId, ctx.association.id));

  const now = new Date().toISOString();
  const cleanedIncomingKey = parsed.data.apiKey
    ?.trim()
    .replace(/^["']+|["']+$/g, "")
    .trim();
  const nextKey = parsed.data.clearKey
    ? ""
    : cleanedIncomingKey
      ? cleanedIncomingKey
      : existing?.apiKey ?? "";

  if (existing) {
    await db
      .update(aiSettings)
      .set({
        provider: parsed.data.provider,
        apiKey: nextKey,
        baseUrl: parsed.data.baseUrl,
        model: parsed.data.model,
        updatedById: ctx.user.id,
        updatedAt: now,
      })
      .where(eq(aiSettings.associationId, ctx.association.id));
  } else {
    await db.insert(aiSettings).values({
      associationId: ctx.association.id,
      provider: parsed.data.provider,
      apiKey: nextKey,
      baseUrl: parsed.data.baseUrl,
      model: parsed.data.model,
      updatedById: ctx.user.id,
      updatedAt: now,
    });
  }

  await logAudit({
    associationId: ctx.association.id,
    actorId: ctx.user.id,
    entityType: "ai_settings",
    entityId: ctx.association.id,
    action: "ai_settings.updated",
    metadata: { provider: parsed.data.provider, hasKey: Boolean(nextKey) },
  });

  return jsonOk({
    ok: true,
    hasDbKey: Boolean(nextKey),
    maskedKey: maskKey(nextKey),
  });
}
