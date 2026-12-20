import { eq } from "drizzle-orm";
import { z } from "zod";
import { systemDb } from "@/db/system-db";
import { systemUsers } from "@/db/system-schema";
import { getCurrentSystemUser, jsonErr, jsonOk } from "@/lib/system-auth";

const OnboardingSchema = z.object({
  completed: z.boolean().default(true),
});

export async function POST(req: Request) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  const body = await req.json().catch(() => ({}));
  const parsed = OnboardingSchema.safeParse(body ?? {});
  const completed = parsed.success ? parsed.data.completed : true;

  await systemDb
    .update(systemUsers)
    .set({ onboardingCompleted: completed })
    .where(eq(systemUsers.id, user.id));

  return jsonOk({ onboardingCompleted: completed });
}
