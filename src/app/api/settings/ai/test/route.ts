import { eq } from "drizzle-orm";
import { db } from "@/db";
import { aiSettings } from "@/db/schema";
import { getAuthedContextWithPerms, jsonErr, jsonOk } from "@/lib/api-helpers";
import { decomposeGoalToTasks } from "@/lib/ai-decomposer";

export async function POST() {
  const ctx = await getAuthedContextWithPerms();
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);
  if (!ctx.permissions.isSecretary) {
    return jsonErr("فقط دبیر انجمن مجاز به تست کلید API است.", 403);
  }

  const [saved] = await db
    .select()
    .from(aiSettings)
    .where(eq(aiSettings.associationId, ctx.association.id));

  const res = await decomposeGoalToTasks({
    goal: "برگزاری یک کارگاه ۲ ساعته معرفی گیت",
    bitName: "BitRoad",
    configOverride: saved?.apiKey
      ? {
          provider: saved.provider,
          apiKey: saved.apiKey,
          baseUrl: saved.baseUrl,
          model: saved.model,
        }
      : undefined,
  });

  return jsonOk({
    ok: res.source !== "fallback",
    source: res.source,
    model: res.model ?? null,
    sampleCount: res.tasks.length,
    message:
      res.source === "fallback"
        ? "اتصال به API خارجی برقرار نشد یا کلید ثبت نشده؛ حالت آفلاین فارسی فعال است."
        : `اتصال موفق به ${res.source} (${res.model}) با ${res.tasks.length} تسک نمونه.`,
  });
}
