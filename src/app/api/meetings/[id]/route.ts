import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { meetingAttendees, meetings } from "@/db/schema";
import {
  ensureActiveTermOrThrow,
  getAuthedContextWithPerms,
  jsonErr,
  jsonOk,
} from "@/lib/api-helpers";
import { createNotification, logAudit } from "@/lib/audit";
import { formatJalali } from "@/lib/jalali";

const PatchMeetingSchema = z.object({
  rsvpStatus: z.enum(["accepted", "declined"]).optional(),
  title: z.string().trim().min(2).max(160).optional(),
  description: z.string().trim().max(1000).optional(),
  location: z.string().trim().max(300).optional(),
  startsAt: z.string().trim().min(1).optional(),
  durationMinutes: z.number().int().min(15).max(480).optional(),
});

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const ctx = await getAuthedContextWithPerms();
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);

  const { id } = await params;
  const [existing] = await db
    .select()
    .from(meetings)
    .where(
      and(eq(meetings.id, id), eq(meetings.associationId, ctx.association.id))
    );
  if (!existing) return jsonErr("جلسه یافت نشد.", 404);

  const termGuard = await ensureActiveTermOrThrow(
    existing.termId,
    ctx.association.id
  );
  if (!termGuard.ok) return jsonErr(termGuard.error, termGuard.status);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonErr("بدنه درخواست نامعتبر است.", 400);
  }

  const parsed = PatchMeetingSchema.safeParse(body);
  if (!parsed.success) return jsonErr("ورودی ویرایش جلسه معتبر نیست.", 400);

  const { rsvpStatus, ...editFields } = parsed.data;
  const hasManagerEdits = Object.values(editFields).some((v) => v !== undefined);

  if (hasManagerEdits) {
    const canManage =
      ctx.permissions.canManageMeetings(existing.bitId) ||
      existing.createdById === ctx.user.id;
    if (!canManage) {
      return jsonErr("عدم دسترسی به ویرایش این جلسه.", 403);
    }

    let startsAtIso: string | undefined;
    if (editFields.startsAt !== undefined) {
      const d = new Date(editFields.startsAt);
      if (Number.isNaN(d.getTime())) {
        return jsonErr("تاریخ و ساعت شروع جلسه معتبر نیست.", 400);
      }
      startsAtIso = d.toISOString();
    }

    await db
      .update(meetings)
      .set({
        ...(editFields.title !== undefined ? { title: editFields.title } : {}),
        ...(editFields.description !== undefined
          ? { description: editFields.description }
          : {}),
        ...(editFields.location !== undefined
          ? { location: editFields.location }
          : {}),
        ...(startsAtIso !== undefined ? { startsAt: startsAtIso } : {}),
        ...(editFields.durationMinutes !== undefined
          ? { durationMinutes: editFields.durationMinutes }
          : {}),
        updatedAt: new Date().toISOString(),
      })
      .where(eq(meetings.id, id));
  }

  if (rsvpStatus !== undefined) {
    const [attendeeRow] = await db
      .select()
      .from(meetingAttendees)
      .where(
        and(
          eq(meetingAttendees.meetingId, id),
          eq(meetingAttendees.userId, ctx.user.id)
        )
      );

    if (attendeeRow) {
      await db
        .update(meetingAttendees)
        .set({ status: rsvpStatus })
        .where(
          and(
            eq(meetingAttendees.meetingId, id),
            eq(meetingAttendees.userId, ctx.user.id)
          )
        );
    } else {
      await db.insert(meetingAttendees).values({
        meetingId: id,
        userId: ctx.user.id,
        status: rsvpStatus,
      });
    }
  }

  return jsonOk({ ok: true });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const ctx = await getAuthedContextWithPerms();
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);

  const { id } = await params;
  const [existing] = await db
    .select()
    .from(meetings)
    .where(
      and(eq(meetings.id, id), eq(meetings.associationId, ctx.association.id))
    );
  if (!existing) return jsonErr("جلسه یافت نشد.", 404);

  const canManage =
    ctx.permissions.canManageMeetings(existing.bitId) ||
    existing.createdById === ctx.user.id;
  if (!canManage) {
    return jsonErr("عدم دسترسی به حذف این جلسه.", 403);
  }

  const termGuard = await ensureActiveTermOrThrow(
    existing.termId,
    ctx.association.id
  );
  if (!termGuard.ok) return jsonErr(termGuard.error, termGuard.status);

  const attendees = await db
    .select({ userId: meetingAttendees.userId })
    .from(meetingAttendees)
    .where(eq(meetingAttendees.meetingId, id));

  await db.delete(meetings).where(eq(meetings.id, id));

  for (const att of attendees) {
    if (att.userId === ctx.user.id) continue;
    await createNotification({
      associationId: ctx.association.id,
      userId: att.userId,
      type: "meeting",
      title: `لغو جلسه: ${existing.title}`,
      body: `جلسه «${existing.title}» در تاریخ ${formatJalali(existing.startsAt, "short")} لغو شد.`,
    });
  }

  await logAudit({
    associationId: ctx.association.id,
    actorId: ctx.user.id,
    entityType: "meeting",
    entityId: id,
    action: "meeting.deleted",
    metadata: { title: existing.title },
  });

  return jsonOk({ ok: true });
}
