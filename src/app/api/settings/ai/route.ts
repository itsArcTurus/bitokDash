import { relayConfigured } from "@/lib/relay-client";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { systemDb } from "@/db/system-db";
import { systemAiSettings, systemAudit } from "@/db/system-schema";
import { getCurrentSystemUser, jsonErr, jsonOk } from "@/lib/system-auth";
import { getAssociationRoot, isSystemSecretary } from "@/lib/system-permissions";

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
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);
  if (!(await isSystemSecretary(user.id))) {
    return jsonErr("فقط دبیر انجمن به تنظیمات کلید API هوش مصنوعی دسترسی دارد.", 403);
  }

  const [row] = await systemDb.select().from(systemAiSettings).limit(1);

  const envHasKey = Boolean(
    relayConfigured() || process.env.GEMINI_API_KEY?.trim() || process.env.AI_API_KEY?.trim()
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
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);
  if (!(await isSystemSecretary(user.id))) {
    return jsonErr("فقط دبیر انجمن می‌تواند کلید API هوش مصنوعی را تغییر دهد.", 403);
  }

  const body = await req.json().catch(() => null);
  const parsed = SaveAiSettingsSchema.safeParse(body);
  if (!parsed.success) return jsonErr("مقادیر تنظیمات هوش مصنوعی معتبر نیست.", 400);

  const [existing] = await systemDb.select().from(systemAiSettings).limit(1);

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

  const root = await getAssociationRoot();

  await systemDb.transaction(async (tx) => {
    if (existing) {
      await tx
        .update(systemAiSettings)
        .set({
          provider: parsed.data.provider,
          apiKey: nextKey,
          baseUrl: parsed.data.baseUrl,
          model: parsed.data.model,
          updatedById: user.id,
          updatedAt: now,
        })
        .where(eq(systemAiSettings.id, existing.id));
    } else {
      await tx.insert(systemAiSettings).values({
        id: "default",
        provider: parsed.data.provider,
        apiKey: nextKey,
        baseUrl: parsed.data.baseUrl,
        model: parsed.data.model,
        updatedById: user.id,
        updatedAt: now,
      });
    }

    await tx.insert(systemAudit).values({
      id: crypto.randomUUID(),
      circleId: root?.id ?? null,
      actorId: user.id,
      entityType: "ai_settings",
      entityId: existing?.id ?? "default",
      action: "ai_settings.updated",
      afterJson: JSON.stringify({
        provider: parsed.data.provider,
        hasKey: Boolean(nextKey),
      }),
      createdAt: now,
    });
  });

  return jsonOk({
    ok: true,
    hasDbKey: Boolean(nextKey),
    maskedKey: maskKey(nextKey),
  });
}
