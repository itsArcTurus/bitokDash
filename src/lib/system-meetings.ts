import { systemTerms } from "@/db/system-schema";
import { withinPeriod, assertWritableCircle } from "./period";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { systemDb } from "@/db/system-db";
import {
  circleMemberships,
  circles,
  systemAudit,
  systemMeetingAttendees,
  systemMeetings,
  systemUsers,
} from "@/db/system-schema";
import { formatJalali, toPersianDigits } from "./jalali";
import { recordNotification } from "./system-notifications";
import {
  collectDescendantCircleIds,
  getAssociationRoot,
  getCirclePermissions,
  getVisibleCirclesForUser,
} from "./system-permissions";
import { ownerTitle } from "./system-rules";

const timestamp = () => new Date().toISOString();

export type MeetingAudienceType =
  | "association"
  | "core_circle"
  | "circle"
  | "custom";

export async function listMeetingsForUser(
  actorId: string,
  filters?: { termId?: string; from?: string; to?: string; circleId?: string }
) {
  const fromDate = filters?.from ? new Date(filters.from) : null;
  const toDate = filters?.to ? new Date(filters.to) : null;

  const [rawMeetings, visibleEntries] = await Promise.all([
    systemDb
      .select()
      .from(systemMeetings)
      .orderBy(asc(systemMeetings.startsAt)),
    getVisibleCirclesForUser(actorId),
  ]);

  const term = filters?.termId ? (await systemDb.select().from(systemTerms).where(eq(systemTerms.id,filters.termId)))[0] : null;
  const filtered = rawMeetings.filter((m) => {
    if(filters?.termId){
      const id=visibleEntries.find(e=>e.circle.id===m.circleId)?.circle.termId;
      if(id ? id!==filters.termId : !withinPeriod(m.startsAt,term??undefined))return false;
    }
    if (filters?.circleId && m.circleId !== filters.circleId) return false;
    const start = new Date(m.startsAt);
    if (fromDate && !Number.isNaN(fromDate.getTime()) && start < fromDate) {
      return false;
    }
    if (toDate && !Number.isNaN(toDate.getTime()) && start > toDate) {
      return false;
    }
    return true;
  });

  if (filtered.length === 0) return [];

  const meetingIds = filtered.map((m) => m.id);
  const [attendeeRows, allUsers] = await Promise.all([
    systemDb
      .select({
        meetingId: systemMeetingAttendees.meetingId,
        userId: systemMeetingAttendees.userId,
        status: systemMeetingAttendees.status,
        fullName: systemUsers.fullName,
      })
      .from(systemMeetingAttendees)
      .innerJoin(systemUsers, eq(systemUsers.id, systemMeetingAttendees.userId))
      .where(inArray(systemMeetingAttendees.meetingId, meetingIds)),
    systemDb
      .select({ id: systemUsers.id, fullName: systemUsers.fullName })
      .from(systemUsers),
  ]);

  const userMap = new Map(allUsers.map((u) => [u.id, u.fullName]));
  const circleMap = new Map(visibleEntries.map((v) => [v.circle.id, v]));

  const attendeesByMeeting = new Map<
    string,
    Array<{ userId: string; fullName: string; status: "invited" | "accepted" | "declined" }>
  >();

  for (const row of attendeeRows) {
    const list = attendeesByMeeting.get(row.meetingId) ?? [];
    list.push({
      userId: row.userId,
      fullName: row.fullName,
      status: row.status,
    });
    attendeesByMeeting.set(row.meetingId, list);
  }

  return filtered
    .map((m) => {
      const circleEntry = m.circleId ? circleMap.get(m.circleId) : undefined;
      const attendees = attendeesByMeeting.get(m.id) ?? [];
      const myEntry = attendees.find((a) => a.userId === actorId);
      const isMyMeeting = Boolean(myEntry) || m.createdById === actorId;
      const canManage =
        m.createdById === actorId ||
        (m.audienceType !== "custom" && Boolean(circleEntry?.permissions.canManageCircle));
      const canView =
        isMyMeeting ||
        m.audienceType === "association" ||
        (m.audienceType === "circle" && Boolean(circleEntry?.permissions.canView));

      return {
        ...m,
        circleTitle: circleEntry?.circle.title ?? null,
        circleKind: circleEntry?.circle.kind ?? null,
        circleOwnerTitle: circleEntry ? ownerTitle(circleEntry.circle) : null,
        creatorName: userMap.get(m.createdById) ?? "",
        attendees,
        myStatus: myEntry?.status ?? null,
        isMyMeeting,
        canManage,
        canView,
      };
    })
    .filter((m) => m.canView)
    .map((m) => {
      const rest = { ...m };
      delete (rest as { canView?: boolean }).canView;
      return rest as Omit<typeof m, "canView">;
    });
}

export async function createMeeting(input: {
  actorId: string;
  title: string;
  description?: string;
  location?: string;
  startsAt: string;
  durationMinutes?: number;
  audienceType: MeetingAudienceType;
  circleId?: string | null;
  attendeeIds?: string[];
}) {
  const title = input.title.trim();
  if (!title) throw new Error("عنوان جلسه الزامی است.");
  if (Number.isNaN(new Date(input.startsAt).getTime())) {
    throw new Error("تاریخ و ساعت جلسه معتبر نیست.");
  }

  const root = await getAssociationRoot();
  const targetCircleId = input.circleId || root?.id || null;
  if (!targetCircleId) {
    throw new Error("انجمن هنوز راه‌اندازی نشده است.");
  }

  await assertWritableCircle(targetCircleId);
  const perms = await getCirclePermissions(input.actorId, targetCircleId);
  if (input.audienceType === "circle" && !perms?.canManageCircle) {
    throw new Error("مجوز ثبت جلسه در محدودهٔ این Circle را ندارید.");
  }

  const allCircles = await systemDb.select().from(circles);
  const isSecretary = Boolean(root && root.ownerId === input.actorId);
  const ownsAnyBit = allCircles.some(
    (c) => c.kind === "bit" && c.status === "active" && c.ownerId === input.actorId
  );

  if (input.audienceType === "custom" && !perms?.canManageCircle &&
      !(ownsAnyBit && targetCircleId === root?.id)) throw new Error("مجوز دعوت ندارید.");
  if (input.audienceType !== "circle" && input.audienceType !== "custom" && targetCircleId !== root?.id)
    throw new Error("محدوده جلسه معتبر نیست.");
  if (input.audienceType === "association" && !isSecretary) {
    throw new Error("فقط دبیر انجمن می‌تواند جلسه برای کل اعضای انجمن ثبت کند.");
  }
  if (input.audienceType === "core_circle" && !isSecretary && !ownsAnyBit) {
    throw new Error("فقط دبیر یا هد بیت می‌تواند جلسهٔ حلقه اصلی ثبت کند.");
  }

  let targetAttendeeIds: string[] = [];

  if (input.audienceType === "association") {
    const activeUsers = await systemDb
      .select({ id: systemUsers.id })
      .from(systemUsers)
      .where(eq(systemUsers.isActive, true));
    targetAttendeeIds = activeUsers.map((u) => u.id);
  } else if (input.audienceType === "core_circle") {
    const coreMembers = await systemDb.select({ id: systemUsers.id }).from(systemUsers)
      .where(and(eq(systemUsers.isActive, true), eq(systemUsers.isCoreMember, true)));
    targetAttendeeIds = Array.from(
      new Set(
        [...allCircles
          .filter((c) => c.status === "active" && (c.kind === "bit" || c.kind === "association"))
          .map((c) => c.ownerId), ...coreMembers.map((member) => member.id)]
      )
    );
  } else if (input.audienceType === "circle") {
    const subtreeIds = [
      targetCircleId,
      ...collectDescendantCircleIds(targetCircleId, allCircles),
    ];
    const [members, circleRows] = await Promise.all([
      systemDb
        .select({ userId: circleMemberships.userId })
        .from(circleMemberships)
        .where(
          and(
            inArray(circleMemberships.circleId, subtreeIds),
            isNull(circleMemberships.leftAt)
          )
        ),
      systemDb
        .select({ ownerId: circles.ownerId })
        .from(circles)
        .where(inArray(circles.id, subtreeIds)),
    ]);
    targetAttendeeIds = Array.from(
      new Set([
        ...members.map((m) => m.userId),
        ...circleRows.map((c) => c.ownerId),
      ])
    );
  } else {
    targetAttendeeIds = input.attendeeIds ?? [];
  }

  const uniqueAttendees = Array.from(new Set([...targetAttendeeIds, input.actorId]));
  const activeAttendees =
    uniqueAttendees.length > 0
      ? await systemDb
          .select({ id: systemUsers.id })
          .from(systemUsers)
          .where(
            and(
              inArray(systemUsers.id, uniqueAttendees),
              eq(systemUsers.isActive, true)
            )
          )
      : [];

  const now = timestamp();
  const id = crypto.randomUUID();
  const durationMinutes = Math.min(Math.max(input.durationMinutes ?? 60, 15), 480);

  const startDate = new Date(input.startsAt);
  const timeStr = toPersianDigits(
    `${String(startDate.getHours()).padStart(2, "0")}:${String(
      startDate.getMinutes()
    ).padStart(2, "0")}`
  );
  const jalaliDate = formatJalali(startDate, "short");

  await systemDb.transaction(async (tx) => {
    await tx.insert(systemMeetings).values({
      id,
      circleId: targetCircleId,
      title,
      description: input.description?.trim() ?? "",
      location: input.location?.trim() ?? "",
      startsAt: startDate.toISOString(),
      durationMinutes,
      audienceType: input.audienceType,
      createdById: input.actorId,
      createdAt: now,
      updatedAt: now,
    });

    for (const att of activeAttendees) {
      await tx.insert(systemMeetingAttendees).values({
        meetingId: id,
        userId: att.id,
        status: att.id === input.actorId ? "accepted" : "invited",
      });
      if (att.id !== input.actorId) {
        await recordNotification(tx, {
          recipientId: att.id,
          circleId: targetCircleId,
          type: "meeting",
          title: `دعوت به جلسه: ${title}`,
          body: `${jalaliDate} ساعت ${timeStr}${input.location?.trim() ? ` · ${input.location.trim()}` : ""}`,
        });
      }
    }

    await tx.insert(systemAudit).values({
      id: crypto.randomUUID(),
      circleId: targetCircleId,
      actorId: input.actorId,
      entityType: "meeting",
      entityId: id,
      action: "meeting.created",
      afterJson: JSON.stringify({
        title,
        startsAt: startDate.toISOString(),
        audienceType: input.audienceType,
        attendeeCount: activeAttendees.length,
      }),
      createdAt: now,
    });
  });

  return id;
}

export async function updateOrRsvpMeeting(input: {
  actorId: string;
  meetingId: string;
  rsvpStatus?: "accepted" | "declined";
  title?: string;
  description?: string;
  location?: string;
  startsAt?: string;
  durationMinutes?: number;
}) {
  const [meeting] = await systemDb
    .select()
    .from(systemMeetings)
    .where(eq(systemMeetings.id, input.meetingId));
  if (!meeting) throw new Error("جلسه یافت نشد.");

  if (input.rsvpStatus) {
    const [att] = await systemDb
      .select()
      .from(systemMeetingAttendees)
      .where(
        and(
          eq(systemMeetingAttendees.meetingId, meeting.id),
          eq(systemMeetingAttendees.userId, input.actorId)
        )
      );
    if (!att) throw new Error("شما به این جلسه دعوت نشده‌اید.");
    await systemDb
      .update(systemMeetingAttendees)
      .set({ status: input.rsvpStatus })
      .where(
        and(
          eq(systemMeetingAttendees.meetingId, meeting.id),
          eq(systemMeetingAttendees.userId, input.actorId)
        )
      );
    return;
  }

  const perms = meeting.circleId
    ? await getCirclePermissions(input.actorId, meeting.circleId)
    : null;
  if (meeting.createdById !== input.actorId && (meeting.audienceType === "custom" || !perms?.canManageCircle)) {
    throw new Error("مجوز ویرایش این جلسه را ندارید.");
  }

  const nextTitle = input.title !== undefined ? input.title.trim() : meeting.title;
  if (!nextTitle) throw new Error("عنوان جلسه الزامی است.");

  const nextStartsAt = input.startsAt
    ? new Date(input.startsAt)
    : new Date(meeting.startsAt);
  if (Number.isNaN(nextStartsAt.getTime())) {
    throw new Error("تاریخ و ساعت جلسه معتبر نیست.");
  }

  const now = timestamp();
  await systemDb
    .update(systemMeetings)
    .set({
      title: nextTitle,
      description:
        input.description !== undefined
          ? input.description.trim()
          : meeting.description,
      location:
        input.location !== undefined ? input.location.trim() : meeting.location,
      startsAt: nextStartsAt.toISOString(),
      durationMinutes: input.durationMinutes ?? meeting.durationMinutes,
      updatedAt: now,
    })
    .where(eq(systemMeetings.id, meeting.id));
}

export async function deleteMeeting(input: {
  actorId: string;
  meetingId: string;
}) {
  const [meeting] = await systemDb
    .select()
    .from(systemMeetings)
    .where(eq(systemMeetings.id, input.meetingId));
  if (!meeting) throw new Error("جلسه یافت نشد.");

  const perms = meeting.circleId
    ? await getCirclePermissions(input.actorId, meeting.circleId)
    : null;
  if (meeting.createdById !== input.actorId && (meeting.audienceType === "custom" || !perms?.canManageCircle)) {
    throw new Error("مجوز حذف این جلسه را ندارید.");
  }

  const now = timestamp();
  await systemDb.transaction(async (tx) => {
    await tx.delete(systemMeetings).where(eq(systemMeetings.id, meeting.id));
    await tx.insert(systemAudit).values({
      id: crypto.randomUUID(),
      circleId: meeting.circleId,
      actorId: input.actorId,
      entityType: "meeting",
      entityId: meeting.id,
      action: "meeting.deleted",
      beforeJson: JSON.stringify({ title: meeting.title, startsAt: meeting.startsAt }),
      createdAt: now,
    });
  });
}
