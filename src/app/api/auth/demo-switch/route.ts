import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import {
  createSessionToken,
  setActiveAssociationCookie,
  setSessionCookie,
} from "@/lib/auth";
import { jsonErr, jsonOk } from "@/lib/api-helpers";

const SwitchSchema = z.object({
  username: z.string().min(1),
});

export async function POST(req: Request) {
  if (process.env.ENABLE_DEMO_SWITCHER !== "true") {
    return jsonErr("سوییچر دمو غیرفعال است.", 403);
  }

  const body = await req.json();
  const parsed = SwitchSchema.safeParse(body);
  if (!parsed.success) return jsonErr("نام کاربری نامعتبر است.", 400);

  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.username, parsed.data.username));
  if (!user) return jsonErr("کاربر دمو یافت نشد.", 404);

  const token = await createSessionToken({
    userId: user.id,
    username: user.username,
  });
  await setSessionCookie(token);
  await setActiveAssociationCookie("assoc-bitok");

  return jsonOk({
    ok: true,
    user: { id: user.id, username: user.username, fullName: user.fullName },
  });
}
