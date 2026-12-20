import { z } from "zod";
import {
  getCurrentSystemUser,
  handleRouteError,
  jsonErr,
  jsonOk,
} from "@/lib/system-auth";
import { createMeeting, listMeetingsForUser } from "@/lib/system-meetings";

const CreateMeetingSchema = z.object({
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(1000).optional().default(""),
  location: z.string().trim().max(300).optional().default(""),
  startsAt: z.string().trim().min(1),
  durationMinutes: z.number().int().min(15).max(480).optional().default(60),
  audienceType: z.enum(["association", "core_circle", "circle", "custom"]),
  circleId: z.string().min(1).nullable().optional(),
  attendeeIds: z.array(z.string().min(1)).optional(),
});

export async function GET(req: Request) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const { searchParams } = new URL(req.url);
    const from = searchParams.get("from") || undefined;
    const to = searchParams.get("to") || undefined;
    const circleId = searchParams.get("circleId") || undefined;

    const meetings = await listMeetingsForUser(user.id, { from, to, circleId,termId:searchParams.get("termId")||undefined });
    return jsonOk({ meetings });
  } catch (err) {
    return handleRouteError(err, "خطا در دریافت لیست جلسات.");
  }
}

export async function POST(req: Request) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const body = await req.json().catch(() => null);
    const parsed = CreateMeetingSchema.safeParse(body);
    if (!parsed.success) {
      return jsonErr("اطلاعات جلسه معتبر نیست.", 400);
    }

    const id = await createMeeting({
      actorId: user.id,
      ...parsed.data,
    });

    return jsonOk({ id }, 201);
  } catch (err) {
    return handleRouteError(err, "خطا در ثبت جلسه.");
  }
}
