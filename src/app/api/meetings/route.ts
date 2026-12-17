import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  associationMemberships,
  bitMemberships,
  bits,
  meetingAttendees,
  meetings,
  tags,
  users,
} from "@/db/schema";
import {
  ensureActiveTermOrThrow,
  getAuthedContextWithPerms,
  jsonErr,
  jsonOk,
} from "@/lib/api-helpers";
import { createNotification, logAudit } from "@/lib/audit";
import { formatJalali, toPersianDigits } from "@/lib/jalali";

const CreateMeetingSchema = z.object({
  termId: z.string().nullable().optional(),
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(1000).default(""),
  location: z.string().trim().max(300).default(""),
  startsAt: z.string().trim().min(1),
  durationMinutes: z.number().int().min(15).max(480).default(60),
  audienceType: z.enum(["association", "core_circle", "bit", "custom"]),
  bitId: z.string().nullable().optional(),
  tagId: z.string().nullable().optional(),
  attendeeIds: z.array(z.string()).optional(),
});

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const ctx = await getAuthedContextWithPerms(searchParams.get("termId"));
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);

  if (!ctx.activeTerm) {
    return jsonOk({ meetings: [] });
  }

  const fromParam = searchParams.get("from");
  const toParam = searchParams.get("to");
  const fromDate = fromParam ? new Date(fromParam) : null;
  const toDate = toParam ? new Date(toParam) : null;

  const rawMeetings = await db
    .select()
    .from(meetings)
    .where(
      and(
        eq(meetings.associationId, ctx.association.id),
        eq(meetings.termId, ctx.activeTerm.id)
      )
    )
    .orderBy(asc(meetings.startsAt));

  const filteredMeetings = rawMeetings.filter((m) => {
    const start = new Date(m.startsAt);
    if (fromDate && !Number.isNaN(fromDate.getTime()) && start < fromDate) {
      return false;
    }
    if (toDate && !Number.isNaN(toDate.getTime()) && start > toDate) {
      return false;
    }
    return true;
  });

  if (filteredMeetings.length === 0) {
    return jsonOk({ meetings: [] });
  }

  const meetingIds = filteredMeetings.map((m) => m.id);

  const [attendeeRows, assocBits, assocTags, allUsers] = await Promise.all([
    db
      .select({
        meetingId: meetingAttendees.meetingId,
        userId: meetingAttendees.userId,
        status: meetingAttendees.status,
        fullName: users.fullName,
        avatarColor: users.avatarColor,
      })
      .from(meetingAttendees)
      .innerJoin(users, eq(users.id, meetingAttendees.userId))
      .where(inArray(meetingAttendees.meetingId, meetingIds)),
    db.select().from(bits).where(eq(bits.associationId, ctx.association.id)),
    db.select().from(tags).where(eq(tags.associationId, ctx.association.id)),
    db
      .select({
        id: users.id,
        fullName: users.fullName,
      })
      .from(users),
  ]);

  const bitMap = new Map(assocBits.map((b) => [b.id, b]));
  const tagMap = new Map(assocTags.map((t) => [t.id, t]));
  const userMap = new Map(allUsers.map((u) => [u.id, u]));

  const attendeesByMeeting = new Map<
    string,
    Array<{
      userId: string;
      fullName: string;
      avatarColor: string;
      status: "invited" | "accepted" | "declined";
    }>
  >();

  for (const row of attendeeRows) {
    const list = attendeesByMeeting.get(row.meetingId) ?? [];
    list.push({
      userId: row.userId,
      fullName: row.fullName,
      avatarColor: row.avatarColor,
      status: row.status,
    });
    attendeesByMeeting.set(row.meetingId, list);
  }

  const result = filteredMeetings.map((m) => {
    const bit = m.bitId ? bitMap.get(m.bitId) : undefined;
    const tag = m.tagId ? tagMap.get(m.tagId) : undefined;
    const creator = userMap.get(m.createdById);
    const attendees = attendeesByMeeting.get(m.id) ?? [];
    const myEntry = attendees.find((a) => a.userId === ctx.user.id);

    return {
      id: m.id,
      title: m.title,
      description: m.description,
      location: m.location,
      startsAt: m.startsAt,
      durationMinutes: m.durationMinutes,
      audienceType: m.audienceType,
      bitId: m.bitId,
      bitName: bit?.name ?? null,
      bitColor: bit?.color ?? null,
      tagId: m.tagId,
      tagName: tag?.name ?? null,
      createdById: m.createdById,
      creatorName: creator?.fullName ?? "کاربر",
      attendees,
      myStatus: myEntry?.status ?? null,
      isMyMeeting: Boolean(myEntry) || m.createdById === ctx.user.id,
      canManage:
        ctx.permissions.canManageMeetings(m.bitId) ||
        m.createdById === ctx.user.id,
    };
  });

  const visibleResult = ctx.permissions.canViewMeetings
    ? result
    : result.filter((m) => m.isMyMeeting);

  return jsonOk({ meetings: visibleResult });
}

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonErr("بدنه درخواست نامعتبر است.", 400);
  }

  const parsed = CreateMeetingSchema.safeParse(body);
  if (!parsed.success) {
    return jsonErr("اطلاعات جلسه معتبر نیست.", 400);
  }

  const data = parsed.data;
  const ctx = await getAuthedContextWithPerms(data.termId ?? null);
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);

  if (!ctx.activeTerm) {
    return jsonErr("دوره فعالی برای ثبت جلسه وجود ندارد.", 400);
  }

  const termGuard = await ensureActiveTermOrThrow(
    ctx.activeTerm.id,
    ctx.association.id
  );
  if (!termGuard.ok) return jsonErr(termGuard.error, termGuard.status);

  const startDate = new Date(data.startsAt);
  if (Number.isNaN(startDate.getTime())) {
    return jsonErr("تاریخ و ساعت شروع جلسه معتبر نیست.", 400);
  }

  const cleanBitId = data.bitId || null;
  const cleanTagId = data.tagId || null;

  if (data.audienceType === "association") {
    if (!ctx.permissions.isSecretary) {
      return jsonErr("فقط دبیر انجمن می‌تواند جلسه عمومی انجمن ثبت کند.", 403);
    }
  } else if (data.audienceType === "core_circle") {
    if (!ctx.permissions.canCreateAnyMeeting) {
      return jsonErr("عدم دسترسی به ثبت جلسه حلقه اصلی.", 403);
    }
  } else if (data.audienceType === "bit") {
    if (!cleanBitId) {
      return jsonErr("برای جلسه بیت، انتخاب بیت الزامی است.", 400);
    }
    if (!ctx.permissions.canManageMeetings(cleanBitId)) {
      return jsonErr("عدم دسترسی به ثبت جلسه برای این بیت.", 403);
    }
  } else {
    if (!ctx.permissions.canCreateAnyMeeting) {
      return jsonErr("عدم دسترسی به ثبت جلسه.", 403);
    }
  }

  if (cleanBitId) {
    const [bitRow] = await db
      .select({ id: bits.id })
      .from(bits)
      .where(
        and(eq(bits.id, cleanBitId), eq(bits.associationId, ctx.association.id))
      );
    if (!bitRow) return jsonErr("بیت انتخاب‌شده یافت نشد.", 404);
  }

  if (cleanTagId) {
    const [tagRow] = await db
      .select({ id: tags.id })
      .from(tags)
      .where(
        and(eq(tags.id, cleanTagId), eq(tags.associationId, ctx.association.id))
      );
    if (!tagRow) return jsonErr("رویداد انتخاب‌شده یافت نشد.", 404);
  }

  const assocMembers = await db
    .select({ userId: associationMemberships.userId })
    .from(associationMemberships)
    .where(eq(associationMemberships.associationId, ctx.association.id));
  const assocMemberSet = new Set(assocMembers.map((m) => m.userId));

  const attendeeSet = new Set<string>();
  if (data.audienceType === "association") {
    for (const m of assocMembers) attendeeSet.add(m.userId);
    attendeeSet.add(ctx.user.id);
  } else if (data.audienceType === "core_circle") {
    for (const uid of ctx.permissions.coreCircleUserIds) attendeeSet.add(uid);
    attendeeSet.add(ctx.user.id);
  } else if (data.audienceType === "bit" && cleanBitId) {
    const bitMembers = await db
      .select({ userId: bitMemberships.userId })
      .from(bitMemberships)
      .where(eq(bitMemberships.bitId, cleanBitId));
    for (const bm of bitMembers) attendeeSet.add(bm.userId);
    attendeeSet.add(ctx.user.id);
  } else {
    for (const uid of data.attendeeIds ?? []) {
      if (assocMemberSet.has(uid)) {
        attendeeSet.add(uid);
      }
    }
    attendeeSet.add(ctx.user.id);
  }

  const attendeeUserIds = Array.from(attendeeSet);
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const startsAtIso = startDate.toISOString();

  await db.insert(meetings).values({
    id,
    associationId: ctx.association.id,
    termId: ctx.activeTerm.id,
    bitId: cleanBitId,
    tagId: cleanTagId,
    title: data.title,
    description: data.description,
    location: data.location,
    startsAt: startsAtIso,
    durationMinutes: data.durationMinutes,
    audienceType: data.audienceType,
    createdById: ctx.user.id,
    createdAt: now,
    updatedAt: now,
  });

  if (attendeeUserIds.length > 0) {
    await db.insert(meetingAttendees).values(
      attendeeUserIds.map((uid) => ({
        meetingId: id,
        userId: uid,
        status: uid === ctx.user.id ? ("accepted" as const) : ("invited" as const),
      }))
    );
  }

  const hh = String(startDate.getHours()).padStart(2, "0");
  const mm = String(startDate.getMinutes()).padStart(2, "0");
  const hhmm = `${hh}:${mm}`;
  const notifBody = `${formatJalali(startDate, "short")} ساعت ${toPersianDigits(hhmm)} · ${data.location || "بدون مکان ثبت‌شده"}`;

  for (const uid of attendeeUserIds) {
    if (uid === ctx.user.id) continue;
    await createNotification({
      associationId: ctx.association.id,
      userId: uid,
      type: "meeting",
      title: `دعوت به جلسه: ${data.title}`,
      body: notifBody,
    });
  }

  await logAudit({
    associationId: ctx.association.id,
    actorId: ctx.user.id,
    entityType: "meeting",
    entityId: id,
    action: "meeting.created",
    metadata: {
      title: data.title,
      audienceType: data.audienceType,
      bitId: cleanBitId,
      startsAt: startsAtIso,
      attendeesCount: attendeeUserIds.length,
    },
  });

  return jsonOk({ id }, 201);
}
