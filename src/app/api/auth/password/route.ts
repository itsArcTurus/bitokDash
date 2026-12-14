import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getCurrentUser, hashPassword, verifyPassword } from "@/lib/auth";
import { jsonErr, jsonOk } from "@/lib/api-helpers";

const PasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(6),
});

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  const body = await req.json();
  const parsed = PasswordSchema.safeParse(body);
  if (!parsed.success) {
    return jsonErr("رمز عبور جدید باید حداقل ۶ کاراکتر باشد.", 400);
  }

  const [dbUser] = await db.select().from(users).where(eq(users.id, user.id));
  if (!dbUser || !(await verifyPassword(parsed.data.currentPassword, dbUser.passwordHash))) {
    return jsonErr("رمز عبور فعلی صحیح نیست.", 400);
  }

  await db
    .update(users)
    .set({
      passwordHash: await hashPassword(parsed.data.newPassword),
      mustChangePassword: false,
    })
    .where(eq(users.id, user.id));

  return jsonOk({ ok: true });
}
