import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  bits,
  meetingAttendees,
  meetings,
  tags,
  users,
} from "@/db/schema";
import { getAuthedContextWithPerms, jsonErr, jsonOk } from "@/lib/api-helpers";
import {
  computeEventCriticalPath,
  type CriticalPathEdgeInput,
} from "@/lib/critical-path";
import { toLocalDateKey } from "@/lib/jalali";
import { getHydratedTasks, type HydratedTask } from "@/lib/task-queries";

type RoleView =
  | "secretary"
  | "coordinator"
  | "bit_member"
  | "mentor"
  | "association_member";

function isOpenStatus(status: HydratedTask["status"]): boolean {
  return (
    status === "in_progress" ||
    status === "pause_requested" ||
    status === "blocked"
  );
}

function scoreTaskUrgency(
  t: HydratedTask,
  todayKey: string,
  currentUserId: string
): number {
  let score = 0;
  if (t.status === "pause_requested") score += 120;
  if (t.blockingCleared) score += 100;
  if (t.relativeDeadline.isOverdue) score += 80;
  if (t.deadline && toLocalDateKey(t.deadline) === todayKey) score += 60;
  if (t.status === "blocked") score += 45;
  if (t.priority === "high") score += 25;
  else if (t.priority === "normal") score += 10;
  if (t.assigneeId === currentUserId) score += 5;
  return score;
}

function buildBitHealthItem(
  b: { id: string; name: string; slug: string; color: string },
  allTasks: HydratedTask[]
) {
  const bt = allTasks.filter((t) => t.bitId === b.id);
  const completed = bt.filter((t) => t.status === "completed").length;
  const cancelled = bt.filter((t) => t.status === "cancelled").length;
  const openTasks = bt.filter((t) => isOpenStatus(t.status));
  const overdue = openTasks.filter((t) => t.relativeDeadline.isOverdue).length;
  const blocked = bt.filter((t) => t.status === "blocked").length;
  const pauseRequested = bt.filter((t) => t.status === "pause_requested").length;
  const denom = bt.length - cancelled;
  const progress = denom <= 0 ? 0 : Math.round((completed / denom) * 100);

  const healthScore = Math.max(
    10,
    Math.min(100, 100 - blocked * 20 - overdue * 14 - pauseRequested * 8)
  );
  const healthStatus =
    healthScore >= 75
      ? ("healthy" as const)
      : healthScore >= 45
        ? ("at_risk" as const)
        : ("critical" as const);
  const healthLabel =
    healthStatus === "healthy"
      ? ("سالم" as const)
      : healthStatus === "at_risk"
        ? ("نیازمند توجه" as const)
        : ("بحرانی" as const);

  return {
    id: b.id,
    name: b.name,
    slug: b.slug,
    color: b.color,
    total: bt.length,
    open: openTasks.length,
    completed,
    overdue,
    blocked,
    progress,
    healthScore,
    healthStatus,
    healthLabel,
  };
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const ctx = await getAuthedContextWithPerms(searchParams.get("termId"));
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);

  const roleView: RoleView = ctx.permissions.isSecretary
    ? "secretary"
    : ctx.permissions.coordinatedBitIds.length > 0
      ? "coordinator"
      : ctx.permissions.mentorTagIds.length > 0 ||
          ctx.permissions.mentorBitIds.length > 0
        ? "mentor"
        : ctx.permissions.memberBitIds.length > 0
          ? "bit_member"
          : "association_member";

  const [allTasks, assocBits, assocTags, rawMeetings, allUsers] =
    await Promise.all([
      getHydratedTasks({
        associationId: ctx.association.id,
        termId: ctx.activeTerm?.id,
      }),
      db.select().from(bits).where(eq(bits.associationId, ctx.association.id)),
      db.select().from(tags).where(eq(tags.associationId, ctx.association.id)),
      ctx.activeTerm
        ? db
            .select()
            .from(meetings)
            .where(
              and(
                eq(meetings.associationId, ctx.association.id),
                eq(meetings.termId, ctx.activeTerm.id)
              )
            )
            .orderBy(asc(meetings.startsAt))
        : Promise.resolve([]),
      db.select({ id: users.id, fullName: users.fullName }).from(users),
    ]);

  const now = new Date();
  const todayKey = toLocalDateKey(now);
  const coordBitSet = new Set(ctx.permissions.coordinatedBitIds);
  const userBitSet = new Set([
    ...ctx.permissions.coordinatedBitIds,
    ...ctx.permissions.memberBitIds,
    ...ctx.permissions.mentorBitIds,
  ]);

  const visibleTasks = allTasks.filter((t) =>
    ctx.permissions.canViewTask(t, ctx.user.id)
  );
  const openTasks = visibleTasks.filter((t) => isOpenStatus(t.status));
  const isUrgent = (t: HydratedTask) =>
    t.status === "pause_requested" ||
    t.blockingCleared ||
    t.relativeDeadline.isOverdue ||
    Boolean(t.deadline && toLocalDateKey(t.deadline) === todayKey);

  let rawTodayPool: HydratedTask[];
  if (roleView === "secretary") {
    rawTodayPool = openTasks.filter(
      (t) => t.assigneeId === ctx.user.id || isUrgent(t)
    );
  } else if (roleView === "coordinator") {
    rawTodayPool = openTasks.filter(
      (t) =>
        t.assigneeId === ctx.user.id ||
        (coordBitSet.has(t.bitId) && isUrgent(t))
    );
  } else {
    rawTodayPool = openTasks.filter((t) => t.assigneeId === ctx.user.id);
  }

  const dedupedTodayPool = Array.from(
    new Map(rawTodayPool.map((t) => [t.id, t])).values()
  ).sort(
    (a, b) =>
      scoreTaskUrgency(b, todayKey, ctx.user.id) -
      scoreTaskUrgency(a, todayKey, ctx.user.id)
  );

  const todayTasks = dedupedTodayPool.slice(0, 10).map((t) => ({
    ...t,
    isAssignedToMe: t.assigneeId === ctx.user.id,
  }));

  // 2. Meetings (todayMeetings & upcomingMeetings)
  const meetingIds = rawMeetings.map((m) => m.id);
  const attendeeRows =
    meetingIds.length > 0
      ? await db
          .select({
            meetingId: meetingAttendees.meetingId,
            userId: meetingAttendees.userId,
            status: meetingAttendees.status,
            fullName: users.fullName,
            avatarColor: users.avatarColor,
          })
          .from(meetingAttendees)
          .innerJoin(users, eq(users.id, meetingAttendees.userId))
          .where(inArray(meetingAttendees.meetingId, meetingIds))
      : [];

  const bitMap = new Map(assocBits.map((b) => [b.id, b]));
  const tagMap = new Map(assocTags.map((tg) => [tg.id, tg]));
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

  const hydratedMeetings = rawMeetings.map((m) => {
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

  const visibleMeetings =
    roleView === "secretary"
      ? hydratedMeetings
      : hydratedMeetings.filter((m) => m.isMyMeeting);

  const todayMeetings = visibleMeetings.filter(
    (m) => toLocalDateKey(m.startsAt) === todayKey
  );

  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    0,
    0,
    0,
    0
  );
  const endOf7Days = new Date(startOfToday);
  endOf7Days.setDate(startOfToday.getDate() + 7);
  endOf7Days.setHours(23, 59, 59, 999);

  const upcomingMeetings = visibleMeetings
    .filter((m) => {
      const start = new Date(m.startsAt);
      return start >= startOfToday && start <= endOf7Days;
    })
    .slice(0, 6);

  // 3. Event CPM for every tag in assocTags
  const allEventSummaries = assocTags.map((tag) => {
    const eventTasks = allTasks.filter((t) =>
      t.tags.some((tg) => tg.id === tag.id)
    );
    const edges: CriticalPathEdgeInput[] = [];
    for (const t of eventTasks) {
      for (const depId of t.dependsOnTaskIds) {
        edges.push({ fromTaskId: depId, toTaskId: t.id });
      }
    }

    const analysis = computeEventCriticalPath({
      event: {
        id: tag.id,
        name: tag.name,
        color: tag.color,
        description: tag.description,
        targetDate: tag.targetDate,
      },
      tasks: eventTasks.map((t) => ({
        ...t,
        isOverdue: t.relativeDeadline.isOverdue,
      })),
      edges,
      now,
    });

    return {
      tagBitId: tag.bitId,
      eventTasks,
      summary: {
        id: tag.id,
        name: tag.name,
        color: tag.color,
        description: tag.description,
        targetDate: tag.targetDate,
        healthScore: analysis.healthScore,
        healthStatus: analysis.healthStatus,
        healthLabel: analysis.healthLabel,
        healthReasons: analysis.healthReasons,
        progress: analysis.progress,
        totalTasks: analysis.stats.total,
        completedTasks: analysis.stats.completed,
        criticalTotal: analysis.stats.criticalTotal,
        criticalCompleted: analysis.stats.criticalCompleted,
        criticalBlocked: analysis.stats.criticalBlocked,
        criticalOverdue: analysis.stats.criticalOverdue,
        nextCriticalTask: analysis.nextCriticalTask,
        participatingBits: analysis.lanes,
      },
    };
  });

  const upcomingEvents = allEventSummaries
    .filter((e) => {
      if (!e.summary.targetDate) return false;
      const target = new Date(e.summary.targetDate);
      if (Number.isNaN(target.getTime())) return false;
      const targetDay = new Date(
        target.getFullYear(),
        target.getMonth(),
        target.getDate()
      );
      const diffDays = Math.round(
        (targetDay.getTime() - startOfToday.getTime()) / (1000 * 60 * 60 * 24)
      );
      return diffDays >= -1 && diffDays <= 14;
    })
    .sort((a, b) =>
      (a.summary.targetDate ?? "").localeCompare(b.summary.targetDate ?? "")
    )
    .map((e) => e.summary);

  let myEvents;
  if (roleView === "secretary") {
    myEvents = [...allEventSummaries]
      .sort(
        (a, b) =>
          a.summary.healthScore - b.summary.healthScore ||
          b.summary.totalTasks -
            b.summary.completedTasks -
            (a.summary.totalTasks - a.summary.completedTasks)
      )
      .map((e) => e.summary);
  } else {
    const matched = allEventSummaries.filter((e) => {
      const hasAssignedTask = e.eventTasks.some(
        (t) => t.assigneeId === ctx.user.id
      );
      const tagOwnedByUserBit = Boolean(
        e.tagBitId && userBitSet.has(e.tagBitId)
      );
      const participatingBitMatches = e.summary.participatingBits.some((b) =>
        userBitSet.has(b.id)
      );
      return hasAssignedTask || tagOwnedByUserBit || participatingBitMatches;
    });

    if (matched.length > 0) {
      myEvents = matched.map((e) => e.summary);
    } else {
      myEvents = allEventSummaries
        .filter((e) => e.tagBitId === null)
        .map((e) => e.summary);
    }
  }

  // 4. Role Panel (strictly scoped)
  let rolePanel:
    | {
        kind: "secretary_bits";
        bits: ReturnType<typeof buildBitHealthItem>[];
      }
    | {
        kind: "coordinator_overview";
        myBits: ReturnType<typeof buildBitHealthItem>[];
        allEvents: Array<(typeof allEventSummaries)[number]["summary"]>;
      }
    | null = null;

  if (roleView === "secretary") {
    rolePanel = {
      kind: "secretary_bits",
      bits: assocBits.map((b) => buildBitHealthItem(b, allTasks)),
    };
  } else if (roleView === "coordinator") {
    rolePanel = {
      kind: "coordinator_overview",
      myBits: assocBits
        .filter((b) => coordBitSet.has(b.id))
        .map((b) => buildBitHealthItem(b, allTasks)),
      allEvents: allEventSummaries.map((e) => e.summary),
    };
  }

  // 1b. Attention Tasks ("نیازمند توجه"): unassigned in coordinated bits, cross-bit tasks, or pause_requested/blocked
  const attentionTasks = visibleTasks
    .filter((t) => {
      if (t.status === "completed" || t.status === "cancelled") return false;
      const isUnassignedForMe =
        t.assigneeId === null &&
        (ctx.permissions.isSecretary || coordBitSet.has(t.bitId));
      const needsDecision =
        t.status === "pause_requested" || t.status === "blocked";
      const isNewCrossBit =
        t.creatorId !== ctx.user.id &&
        Date.now() - new Date(t.createdAt).getTime() <= 48 * 60 * 60 * 1000 &&
        (coordBitSet.has(t.bitId) || t.assigneeId === ctx.user.id);
      return isUnassignedForMe || needsDecision || isNewCrossBit;
    })
    .sort(
      (a, b) =>
        scoreTaskUrgency(b, todayKey, ctx.user.id) -
        scoreTaskUrgency(a, todayKey, ctx.user.id)
    )
    .slice(0, 6)
    .map((t) => ({
      ...t,
      attentionReason:
        t.assigneeId === null
          ? ("نیازمند تعیین مسئول / منتور" as const)
          : t.status === "pause_requested"
            ? ("درخواست وقفه / تصمیم" as const)
            : t.status === "blocked"
              ? ("متوقف‌شده" as const)
              : ("تسک جدید مرتبط با بیت شما" as const),
    }));

  // 5. Mentor Guidance & Team Awareness Panel (Part 8 of Mentor Spec)
  const mentorTagSet = new Set(ctx.permissions.mentorTagIds);
  let mentorPanel: {
    subSectionNames: string[];
    totalActive: number;
    attentionTasks: Array<
      HydratedTask & {
        mentorReason: "عقب‌افتاده" | "متوقف" | "در انتظار بررسی" | "بدون آپدیت";
      }
    >;
    memberAwareness: Array<{
      userId: string;
      fullName: string;
      activeCount: number;
      overdueCount: number;
      blockedCount: number;
    }>;
  } | null = null;

  if (mentorTagSet.size > 0) {
    const threeDaysMs = 3 * 24 * 60 * 60 * 1000;
    const nowTime = Date.now();
    const mentorTeamTasks = visibleTasks.filter(
      (t) =>
        isOpenStatus(t.status) &&
        t.tags.some((tg) => mentorTagSet.has(tg.id))
    );

    const attentionItems = mentorTeamTasks
      .map((t) => {
        const isStale =
          nowTime - new Date(t.updatedAt).getTime() > threeDaysMs;
        const mentorReason:
          | "عقب‌افتاده"
          | "متوقف"
          | "در انتظار بررسی"
          | "بدون آپدیت"
          | null =
          t.status === "blocked"
            ? "متوقف"
            : t.relativeDeadline.isOverdue
              ? "عقب‌افتاده"
              : t.status === "pause_requested"
                ? "در انتظار بررسی"
                : isStale
                  ? "بدون آپدیت"
                  : null;
        return mentorReason ? { ...t, mentorReason } : null;
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .slice(0, 8);

    const memberMap = new Map<
      string,
      {
        userId: string;
        fullName: string;
        activeCount: number;
        overdueCount: number;
        blockedCount: number;
      }
    >();
    for (const t of mentorTeamTasks) {
      if (!t.assigneeId || !t.assigneeName) continue;
      let entry = memberMap.get(t.assigneeId);
      if (!entry) {
        entry = {
          userId: t.assigneeId,
          fullName: t.assigneeName,
          activeCount: 0,
          overdueCount: 0,
          blockedCount: 0,
        };
        memberMap.set(t.assigneeId, entry);
      }
      entry.activeCount += 1;
      if (t.relativeDeadline.isOverdue) entry.overdueCount += 1;
      if (t.status === "blocked") entry.blockedCount += 1;
    }

    mentorPanel = {
      subSectionNames: assocTags
        .filter((tg) => mentorTagSet.has(tg.id))
        .map((tg) => tg.name),
      totalActive: mentorTeamTasks.length,
      attentionTasks: attentionItems,
      memberAwareness: Array.from(memberMap.values()),
    };
  }

  return jsonOk({
    roleView,
    todayTasks,
    attentionTasks,
    mentorPanel,
    todayMeetings,
    upcomingMeetings,
    upcomingEvents,
    myEvents,
    rolePanel,
  });
}
