import { isDemoAccount } from "@/lib/demo-accounts";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { logSystemDatabaseError, systemDb } from "@/db/system-db";
import { systemUsers } from "@/db/system-schema";
import {
  createSystemSessionToken,
  jsonErr,
  jsonOk,
  setSystemSessionCookie,
} from "@/lib/system-auth";

const DemoSwitchSchema = z.object({
  username: z.string().trim().min(1),
});

export async function POST(req: Request) {
  if (process.env.ENABLE_DEMO_SWITCHER !== "true") {
    return jsonErr("ورود دمو در این محیط فعال نیست.", 403);
  }

  try {
    const body = await req.json().catch(() => null);
    const parsed = DemoSwitchSchema.safeParse(body);
    if (!parsed.success) {
      return jsonErr("نام کاربری معتبر نیست.", 400);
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

    if (!user || !isDemoAccount(user.id, user.username)) {
      return jsonErr("کاربر دمو در دیتابیس یافت نشد.", 404);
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
    logSystemDatabaseError("DemoSwitch", error);
    return jsonErr("ورود موقتاً در دسترس نیست. دوباره تلاش کنید.", 503);
  }
}
