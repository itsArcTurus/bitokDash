import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { logSystemDatabaseError, systemDb } from "@/db/system-db";
import { systemUsers } from "@/db/system-schema";
import {
  createSystemSessionToken,
  jsonErr,
  jsonOk,
  setSystemSessionCookie,
  verifyPassword,
} from "@/lib/system-auth";

const LoginSchema = z.object({
  username: z.string().trim().min(1),
  password: z.string().min(1),
});

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    const parsed = LoginSchema.safeParse(body);
    if (!parsed.success) {
      return jsonErr("نام کاربری و رمز عبور الزامی است.", 400);
    }

    const [user] = await systemDb
      .select()
      .from(systemUsers)
      .where(
        and(
          eq(systemUsers.username, parsed.data.username.toLowerCase()),
          eq(systemUsers.isActive, true)
        )
      );

    if (!user || !(await verifyPassword(parsed.data.password, user.passwordHash))) {
      return jsonErr("نام کاربری یا رمز عبور اشتباه است.", 401);
    }

    const token = await createSystemSessionToken({
      userId: user.id,
      username: user.username,
    });
    await setSystemSessionCookie(token);

    return jsonOk({
      user: {
        id: user.id,
        username: user.username,
        fullName: user.fullName,
        isActive: user.isActive,
      },
    });
  } catch (error) {
    logSystemDatabaseError("Login", error);
    return jsonErr("ورود موقتاً در دسترس نیست. دوباره تلاش کنید.", 503);
  }
}
