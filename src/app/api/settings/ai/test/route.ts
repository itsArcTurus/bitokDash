import { z } from "zod";
import { systemDb } from "@/db/system-db";
import { systemAiSettings } from "@/db/system-schema";
import { getCurrentSystemUser, jsonErr, jsonOk } from "@/lib/system-auth";
import { isSystemSecretary } from "@/lib/system-permissions";
import { decomposeGoalToTasks } from "@/lib/ai/decomposer";

const TestAiBodySchema = z
  .object({
    provider: z.enum(["gemini", "openai"]).optional(),
    apiKey: z.string().trim().max(300).optional(),
    baseUrl: z.string().trim().max(300).optional(),
    model: z.string().trim().max(120).optional(),
  })
  .optional();

export async function POST(req: Request) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);
  if (!(await isSystemSecretary(user.id))) {
    return jsonErr("فقط دبیر انجمن مجاز به تست کلید API است.", 403);
  }

  let bodyInput: z.infer<typeof TestAiBodySchema>;
  try {
    const rawText = await req.text();
    if (rawText.trim()) {
      const parsed = TestAiBodySchema.safeParse(JSON.parse(rawText));
      if (parsed.success) bodyInput = parsed.data;
    }
  } catch {
    // Allow empty POST body
  }

  const [saved] = await systemDb.select().from(systemAiSettings).limit(1);

  const effectiveProvider = bodyInput?.provider ?? saved?.provider;
  const effectiveApiKey = bodyInput?.apiKey || saved?.apiKey || undefined;
  const effectiveBaseUrl =
    bodyInput?.baseUrl !== undefined ? bodyInput.baseUrl : saved?.baseUrl;
  const effectiveModel =
    bodyInput?.model !== undefined ? bodyInput.model : saved?.model;

  const hasOverride = Boolean(
    effectiveProvider || effectiveApiKey || effectiveBaseUrl || effectiveModel
  );

  const res = await decomposeGoalToTasks({
    goal: "برگزاری یک کارگاه ۲ ساعته معرفی گیت",
    bitName: "BitRoad",
    configOverride: hasOverride
      ? {
          provider: effectiveProvider,
          apiKey: effectiveApiKey,
          baseUrl: effectiveBaseUrl,
          model: effectiveModel,
        }
      : undefined,
  });

  return jsonOk({
    ok: res.source !== "fallback",
    source: res.source,
    model: res.model ?? null,
    sampleCount: res.tasks.length,
    usage: res.usage ?? null,
    errorDetail: res.errorDetail ?? null,
    message:
      res.source === "fallback"
        ? res.errorDetail
          ? `اتصال برقرار نشد (${res.errorDetail}). حالت آفلاین فارسی فعال است.`
          : "اتصال به API خارجی برقرار نشد یا کلید ثبت نشده؛ حالت آفلاین فارسی فعال است."
        : `اتصال موفق به ${res.source} (${res.model}) با ${res.tasks.length} تسک نمونه.`,
  });
}
