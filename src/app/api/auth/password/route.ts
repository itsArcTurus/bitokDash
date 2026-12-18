import { eq } from "drizzle-orm";
import { z } from "zod";
import { systemDb } from "@/db/system-db";
import { systemUsers } from "@/db/system-schema";
import {
  getCurrentSystemUser,
  hashPassword,
  jsonErr,
  jsonOk,
  verifyPassword,
} from "@/lib/system-auth";

const PasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(6).max(120),
});

export async function POST(req: Request) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  const body = await req.json().catch(() => null);
  const parsed = PasswordSchema.safeParse(body);
  if (!parsed.success) {
    return jsonErr("رمز عبور جدید باید حداقل ۶ کاراکتر باشد.", 400);
  }

  const [row] = await systemDb
    .select({ passwordHash: systemUsers.passwordHash })
    .from(systemUsers)
    .where(eq(systemUsers.id, user.id));

  if (!row || !(await verifyPassword(parsed.data.currentPassword, row.passwordHash))) {
    return jsonErr("رمز عبور فعلی اشتباه است.", 400);
  }

  const nextHash = await hashPassword(parsed.data.newPassword);
  await systemDb
    .update(systemUsers)
    .set({ passwordHash: nextHash })
    .where(eq(systemUsers.id, user.id));

  return jsonOk({ ok: true });
}
