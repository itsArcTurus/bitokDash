import { z } from "zod";
import {
  getCurrentSystemUser,
  jsonErr,
  jsonOk,
} from "@/lib/system-auth";
import { markNotificationsRead } from "@/lib/system-notifications";

const ReadBodySchema = z
  .object({
    ids: z.array(z.string().min(1)).optional(),
  })
  .optional();

export async function POST(req: Request) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  let ids: string[] | undefined;
  try {
    const text = await req.text();
    if (text.trim()) {
      const parsed = ReadBodySchema.safeParse(JSON.parse(text));
      if (parsed.success) ids = parsed.data?.ids;
    }
  } catch {
    // Allow empty POST body to mark all read
  }

  await markNotificationsRead(user.id, ids);
  return jsonOk({ ok: true });
}
