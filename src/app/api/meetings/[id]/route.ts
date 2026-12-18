import { z } from "zod";
import {
  getCurrentSystemUser,
  handleRouteError,
  jsonErr,
  jsonOk,
} from "@/lib/system-auth";
import { deleteMeeting, updateOrRsvpMeeting } from "@/lib/system-meetings";

const UpdateMeetingSchema = z.object({
  rsvpStatus: z.enum(["accepted", "declined"]).optional(),
  title: z.string().trim().min(2).max(160).optional(),
  description: z.string().trim().max(1000).optional(),
  location: z.string().trim().max(300).optional(),
  startsAt: z.string().trim().min(1).optional(),
  durationMinutes: z.number().int().min(15).max(480).optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const { id } = await context.params;
    const body = await req.json().catch(() => null);
    const parsed = UpdateMeetingSchema.safeParse(body);
    if (!parsed.success) {
      return jsonErr("مقادیر جلسه معتبر نیست.", 400);
    }

    await updateOrRsvpMeeting({
      actorId: user.id,
      meetingId: id,
      ...parsed.data,
    });

    return jsonOk({ ok: true });
  } catch (err) {
    return handleRouteError(err, "خطا در به‌روزرسانی جلسه.");
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const { id } = await context.params;
    await deleteMeeting({ actorId: user.id, meetingId: id });
    return jsonOk({ ok: true });
  } catch (err) {
    return handleRouteError(err, "خطا در حذف جلسه.");
  }
}
