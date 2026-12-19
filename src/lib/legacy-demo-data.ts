import { formatRelativeJalali } from "./jalali";
import type { HydratedTask } from "./task-queries";
import type { PowerBiTree } from "./powerbi-types";

const now = Date.now();
const iso = (days: number, hours = 0) =>
  new Date(now + days * 86_400_000 + hours * 3_600_000).toISOString();

export const DEMO_BITS = [
  {
    id: "c-bitchallenge",
    name: "BitChallenge",
    slug: "bitchallenge",
    description: "مسابقات برنامه‌نویسی، الگوریتم و هکاتون‌های دانشجویی",
    color: "#254EDB",
    members: [
      { id: "bm-1", userId: "u-sara", fullName: "سارا محمدی", avatarColor: "#0D9488", role: "coordinator" as const },
      { id: "bm-2", userId: "u-ali", fullName: "علی رضایی", avatarColor: "#D97706", role: "member" as const },
      { id: "bm-3", userId: "u-niloofar", fullName: "نیلوفر راد", avatarColor: "#64748B", role: "member" as const },
    ],
    stats: { total: 14, completed: 9, active: 4, blocked: 1, overdue: 1, completionRate: 64 },
  },
  {
    id: "c-bitmedia",
    name: "BitMedia",
    slug: "bitmedia",
    description: "تولید محتوا، طراحی پوستر، موشن و پوشش رسانه‌ای رویدادها",
    color: "#EC4899",
    members: [
      { id: "bm-4", userId: "u-amir", fullName: "امیرحسین مرادی", avatarColor: "#EC4899", role: "coordinator" as const },
      { id: "bm-5", userId: "u-sara", fullName: "سارا محمدی", avatarColor: "#0D9488", role: "member" as const },
    ],
    stats: { total: 10, completed: 7, active: 3, blocked: 0, overdue: 0, completionRate: 70 },
  },
  {
    id: "c-bitlearn",
    name: "BitLearn",
    slug: "bitlearn",
    description: "کارگاه‌های آموزشی، بوت‌کمپ‌ها و دوره‌های مهارتی",
    color: "#0D9488",
    members: [
      { id: "bm-6", userId: "u-reyhane", fullName: "ریحانه شریفی", avatarColor: "#0D9488", role: "coordinator" as const },
      { id: "bm-7", userId: "u-ali", fullName: "علی رضایی", avatarColor: "#D97706", role: "member" as const },
    ],
    stats: { total: 8, completed: 4, active: 3, blocked: 1, overdue: 0, completionRate: 50 },
  },
  {
    id: "c-bitroad",
    name: "BitRoad",
    slug: "bitroad",
    description: "مسیرهای یادگیری، منتورینگ و نقشه‌راه ورود به صنعت",
    color: "#D97706",
    members: [
      { id: "bm-8", userId: "u-ali", fullName: "علی رضایی", avatarColor: "#D97706", role: "coordinator" as const },
    ],
    stats: { total: 6, completed: 5, active: 1, blocked: 0, overdue: 0, completionRate: 83 },
  },
  {
    id: "c-bitalk",
    name: "BiTalk",
    slug: "bitalk",
    description: "نشست‌های تخصصی، تاک‌ها و انتقال تجربه با فارغ‌التحصیلان",
    color: "#7C3AED",
    members: [
      { id: "bm-9", userId: "u-niloofar", fullName: "نیلوفر راد", avatarColor: "#64748B", role: "coordinator" as const },
    ],
    stats: { total: 5, completed: 3, active: 2, blocked: 0, overdue: 0, completionRate: 60 },
  },
  {
    id: "c-zerobit",
    name: "ZeroBit",
    slug: "zerobit",
    description: "پروژه‌های زیرساختی، متن‌باز و ابزارهای داخلی انجمن",
    color: "#475569",
    members: [
      { id: "bm-10", userId: "u-mahdi", fullName: "مهدی کریمی", avatarColor: "#254EDB", role: "coordinator" as const },
    ],
    stats: { total: 7, completed: 6, active: 1, blocked: 0, overdue: 0, completionRate: 86 },
  },
];

export const DEMO_TAGS = [
  {
    id: "c-ev-algo",
    name: "مسابقه الگوریتم پاییزه ۱۴۰۵",
    bitId: "c-bitchallenge",
    bitName: "BitChallenge",
    description: "مسابقه تیمی حل مسئله و الگوریتم در سطح دانشکده",
    color: "#254EDB",
    targetDate: iso(10),
    mentors: [{ id: "u-hamedi", fullName: "دکتر حامدی", avatarColor: "#4F46E5" }],
    teamMembers: [
      { id: "u-sara", fullName: "سارا محمدی", avatarColor: "#0D9488" },
      { id: "u-ali", fullName: "علی رضایی", avatarColor: "#D97706" },
      { id: "u-niloofar", fullName: "نیلوفر راد", avatarColor: "#64748B" },
    ],
    participatingBits: [
      { id: "c-bitchallenge", name: "BitChallenge", color: "#254EDB" },
      { id: "c-bitmedia", name: "BitMedia", color: "#EC4899" },
    ],
    stats: { total: 6, completed: 3, progress: 50 },
  },
  {
    id: "c-ev-ai",
    name: "کارگاه عملی مهندسی پرامپت و AI",
    bitId: "c-bitlearn",
    bitName: "BitLearn",
    description: "کارگاه دو روزه ساخت ایجنت و کاربرد هوش مصنوعی در پروژه",
    color: "#0D9488",
    targetDate: iso(14),
    mentors: [{ id: "u-hamedi", fullName: "دکتر حامدی", avatarColor: "#4F46E5" }],
    teamMembers: [
      { id: "u-ali", fullName: "علی رضایی", avatarColor: "#D97706" },
      { id: "u-reyhane", fullName: "ریحانه شریفی", avatarColor: "#0D9488" },
    ],
    participatingBits: [{ id: "c-bitlearn", name: "BitLearn", color: "#0D9488" }],
    stats: { total: 4, completed: 2, progress: 50 },
  },
  {
    id: "c-wg-media",
    name: "کارگروه هویت بصری و تیزر پاییز",
    bitId: "c-bitmedia",
    bitName: "BitMedia",
    description: "تولید بسته گرافیکی و تیزر رویدادهای نیم‌سال اول",
    color: "#EC4899",
    targetDate: iso(7),
    mentors: [],
    teamMembers: [
      { id: "u-amir", fullName: "امیرحسین مرادی", avatarColor: "#EC4899" },
      { id: "u-sara", fullName: "سارا محمدی", avatarColor: "#0D9488" },
    ],
    participatingBits: [{ id: "c-bitmedia", name: "BitMedia", color: "#EC4899" }],
    stats: { total: 5, completed: 4, progress: 80 },
  },
];

export const DEMO_EVENT_HEALTH = [
  {
    tagId: "c-ev-algo",
    targetDate: iso(10),
    healthScore: 76,
    healthStatus: "at_risk" as const,
    healthLabel: "نیازمند توجه" as const,
    criticalPathLength: 4,
  },
  {
    tagId: "c-ev-ai",
    targetDate: iso(14),
    healthScore: 88,
    healthStatus: "healthy" as const,
    healthLabel: "سالم" as const,
    criticalPathLength: 3,
  },
  {
    tagId: "c-wg-media",
    targetDate: iso(7),
    healthScore: 92,
    healthStatus: "healthy" as const,
    healthLabel: "سالم" as const,
    criticalPathLength: 2,
  },
];

export function makeLegacyHydratedTask(
  overrides: Partial<HydratedTask> & { id: string; title: string }
): HydratedTask {
  const deadline = overrides.deadline ?? iso(1);
  return {
    associationId: "c-assoc",
    termId: "term-1405-1",
    bitId: "c-bitchallenge",
    bitName: "BitChallenge",
    bitColor: "#254EDB",
    description: "",
    status: "in_progress",
    priority: "high",
    assigneeId: "u-ali",
    assigneeName: "علی رضایی",
    assigneeAvatarColor: "#D97706",
    creatorId: "u-sara",
    creatorName: "سارا محمدی",
    deadline,
    relativeDeadline: formatRelativeJalali(deadline),
    completedAt: null,
    blockedByTaskId: null,
    blockedByTaskTitle: null,
    blockedByTaskStatus: null,
    blockingCleared: true,
    blockingDependentsCount: 0,
    blockCategory: null,
    blockReason: null,
    pauseCategory: null,
    pauseReason: null,
    cancelCategory: null,
    cancelReason: null,
    position: 0,
    deletedAt: null,
    createdAt: iso(-5),
    updatedAt: iso(-1),
    tags: [{ id: "c-ev-algo", name: "مسابقه الگوریتم پاییزه ۱۴۰۵", color: "#254EDB" }],
    subtasksTotal: 0,
    subtasksDone: 0,
    commentsCount: 2,
    dependsOnTaskIds: [],
    dependentTaskIds: [],
    ...overrides,
  };
}

export function normalizeLegacyTask(
  raw: Record<string, unknown>,
  termId = "term-1405-1"
): HydratedTask {
  const deadline =
    (raw.deadline as string | null) ?? (raw.dueAt as string | null) ?? null;
  const rawStatus = String(raw.status ?? "in_progress");
  const mappedStatus: HydratedTask["status"] =
    rawStatus === "paused"
      ? "blocked"
      : rawStatus === "unassigned"
        ? "in_progress"
        : (rawStatus as HydratedTask["status"]);
  const eventId = raw.eventId as string | undefined;
  const eventTitle = raw.eventTitle as string | undefined;

  return makeLegacyHydratedTask({
    id: String(raw.id ?? ""),
    title: String(raw.title ?? ""),
    description: String(raw.description ?? ""),
    associationId: String(raw.associationId ?? "c-assoc"),
    termId: String(raw.termId ?? termId),
    bitId: String(raw.bitId ?? eventId ?? "c-bitchallenge"),
    bitName: String(raw.bitName ?? eventTitle ?? "بیتوک"),
    bitColor: String(raw.bitColor ?? "#254EDB"),
    status: mappedStatus,
    priority: (raw.priority as HydratedTask["priority"]) ?? "normal",
    assigneeId: (raw.assigneeId as string | null) ?? null,
    assigneeName: (raw.assigneeName as string | null) ?? null,
    assigneeAvatarColor: (raw.assigneeAvatarColor as string | null) ?? "#254EDB",
    creatorId: String(raw.creatorId ?? raw.createdById ?? ""),
    creatorName: String(raw.creatorName ?? "سیستم"),
    deadline,
    relativeDeadline:
      (raw.relativeDeadline as HydratedTask["relativeDeadline"]) ??
      formatRelativeJalali(deadline),
    completedAt: (raw.completedAt as string | null) ?? null,
    deletedAt: (raw.deletedAt as string | null) ?? null,
    createdAt: String(raw.createdAt ?? new Date().toISOString()),
    updatedAt: String(raw.updatedAt ?? new Date().toISOString()),
    tags: Array.isArray(raw.tags)
      ? (raw.tags as HydratedTask["tags"])
      : eventId && eventTitle
        ? [{ id: eventId, name: eventTitle, color: "#254EDB" }]
        : [],
    subtasksTotal: Number(raw.subtasksTotal ?? 0),
    subtasksDone: Number(raw.subtasksDone ?? 0),
    commentsCount: Number(raw.commentsCount ?? 0),
  });
}

export function getDemoHomePayload(userId: string, isSecretary: boolean) {
  const todayTasks = [
    makeLegacyHydratedTask({
      id: "t-1",
      title: "طراحی و بازبینی بانک سوالات سطح متوسط و سخت",
      assigneeId: userId,
      assigneeName: "شما",
      status: "in_progress",
      deadline: iso(0, 6),
    }),
    makeLegacyHydratedTask({
      id: "t-3",
      title: "ترجمه و یکدست‌سازی صورت سوالات به فارسی",
      status: "pause_requested",
      pauseReason: "تداخل با امتحان میان‌ترم تا فردا",
      deadline: iso(-1),
    }),
    makeLegacyHydratedTask({
      id: "t-4",
      title: "هماهنگی سالن و برق اضطراری روز مسابقه",
      assigneeId: null,
      assigneeName: null,
      status: "in_progress",
      deadline: iso(2),
    }),
  ].map((t) => ({ ...t, isAssignedToMe: t.assigneeId === userId }));

  const bitHealth = DEMO_BITS.map((b) => ({
    id: b.id,
    name: b.name,
    slug: b.slug,
    color: b.color,
    total: b.stats.total,
    open: b.stats.active,
    completed: b.stats.completed,
    overdue: b.stats.overdue,
    blocked: b.stats.blocked,
    progress: b.stats.completionRate,
    healthScore: Math.max(60, b.stats.completionRate + 20),
    healthStatus: b.stats.overdue > 0 ? ("at_risk" as const) : ("healthy" as const),
    healthLabel: b.stats.overdue > 0 ? ("نیازمند توجه" as const) : ("سالم" as const),
  }));

  const eventsSummary = DEMO_TAGS.map((tg, idx) => ({
    id: tg.id,
    name: tg.name,
    color: tg.color,
    description: tg.description,
    targetDate: tg.targetDate,
    healthScore: DEMO_EVENT_HEALTH[idx].healthScore,
    healthStatus: DEMO_EVENT_HEALTH[idx].healthStatus,
    healthLabel: DEMO_EVENT_HEALTH[idx].healthLabel,
    healthReasons: idx === 0 ? ["یک تسک دارای درخواست وقفه"] : [],
    progress: tg.stats.progress,
    totalTasks: tg.stats.total,
    completedTasks: tg.stats.completed,
    criticalTotal: 3,
    criticalCompleted: 1,
    criticalBlocked: idx === 0 ? 1 : 0,
    criticalOverdue: 0,
    nextCriticalTask: {
      id: "t-1",
      title: "طراحی و بازبینی بانک سوالات",
      status: "in_progress" as const,
      bitName: tg.bitName,
      isOverdue: false,
    },
    participatingBits: tg.participatingBits.map((b) => ({
      id: b.id,
      label: b.name,
      color: b.color,
    })),
  }));

  return {
    roleView: isSecretary ? ("secretary" as const) : ("coordinator" as const),
    todayTasks,
    attentionTasks: todayTasks.slice(1).map((t) => ({
      ...t,
      attentionReason: t.status === "pause_requested" ? "درخواست وقفه باز" : "بدون مسئول",
    })),
    mentorPanel: null,
    todayMeetings: [],
    upcomingMeetings: [
      {
        id: "meet-1",
        title: "جلسه هفتگی شورای مرکزی بیتوک",
        description: "بررسی پیشرفت ایونت‌های نیم‌سال اول",
        location: "اتاق انجمن علمی — طبقه دوم",
        startsAt: iso(1, 3),
        durationMinutes: 60,
        audienceType: "association" as const,
        bitId: null,
        bitName: null,
        bitColor: null,
        tagId: null,
        tagName: null,
        myStatus: "accepted" as const,
        isMyMeeting: true,
      },
    ],
    upcomingEvents: eventsSummary,
    myEvents: eventsSummary,
    rolePanel: isSecretary
      ? { kind: "secretary_bits" as const, bits: bitHealth }
      : { kind: "coordinator_overview" as const, myBits: bitHealth.slice(0, 2), allEvents: eventsSummary },
  };
}

export function getDemoDashboardPayload() {
  const powerBi: PowerBiTree = {
    rootTitle: "نمای کلی بیتوک (دمو)",
    level0: DEMO_BITS.map((b) => ({
      key: b.id,
      label: b.name,
      count: b.stats.total,
      secondaryCount: b.stats.completed,
      secondaryLabel: "تکمیل",
      color: b.color,
      targetHref: `/bits/${b.slug}`,
    })),
    level1ByKey: Object.fromEntries(
      DEMO_BITS.map((b) => [
        b.id,
        {
          title: b.name,
          targetHref: `/bits/${b.slug}`,
          nodes: [
            { key: "completed", label: "تکمیل‌شده", count: b.stats.completed, color: "#10B981", targetHref: `/tasks` },
            { key: "active", label: "در جریان", count: b.stats.active, color: "#254EDB", targetHref: `/tasks` },
            { key: "blocked", label: "متوقف / گیر", count: b.stats.blocked, color: "#F59E0B", targetHref: `/tasks` },
          ],
        },
      ])
    ),
    level2ByCompositeKey: {},
  };

  return {
    roleView: "secretary" as const,
    generatedAt: new Date().toISOString(),
    kpis: {
      total: 50,
      open: 14,
      completed: 34,
      overdue: 2,
      attentionNeeded: 3,
      pauseRequested: 1,
      blocked: 2,
      completionRate: 68,
    },
    powerBi,
    velocity: [
      { weekLabel: "هفته ۱ آبان", created: 9, completed: 6 },
      { weekLabel: "هفته ۲ آبان", created: 12, completed: 8 },
      { weekLabel: "هفته ۳ آبان", created: 14, completed: 11 },
      { weekLabel: "هفته ۴ آبان", created: 10, completed: 9 },
      { weekLabel: "هفته ۱ آذر", created: 16, completed: 13 },
      { weekLabel: "هفته ۲ آذر", created: 15, completed: 12 },
    ],
    bottlenecks: {
      breakdown: [
        { key: "block", label: "مسدودشده", kind: "block" as const, count: 2 },
        { key: "pause", label: "درخواست وقفه", kind: "pause" as const, count: 1 },
        { key: "cancel", label: "لغوشده", kind: "cancel" as const, count: 1 },
      ],
      topBlockingTasks: [
        {
          id: "t-1",
          title: "طراحی و بازبینی بانک سوالات",
          bitName: "BitChallenge",
          bitColor: "#254EDB",
          status: "in_progress",
          dependentsCount: 2,
          assigneeName: "علی رضایی",
        },
      ],
    },
    events: DEMO_TAGS.map((tg, i) => ({
      tagId: tg.id,
      name: tg.name,
      color: tg.color,
      isShared: tg.participatingBits.length > 1,
      total: tg.stats.total,
      completed: tg.stats.completed,
      open: tg.stats.total - tg.stats.completed,
      blocked: i === 0 ? 1 : 0,
      progress: tg.stats.progress,
      bitNames: tg.participatingBits.map((b) => b.name),
      targetDate: tg.targetDate,
      healthScore: DEMO_EVENT_HEALTH[i].healthScore,
      healthStatus: DEMO_EVENT_HEALTH[i].healthStatus,
      healthLabel: DEMO_EVENT_HEALTH[i].healthLabel,
      criticalPathLength: DEMO_EVENT_HEALTH[i].criticalPathLength,
    })),
    heatmap: Array.from({ length: 14 }, (_, idx) => ({
      dateKey: iso(-13 + idx).slice(0, 10),
      jalaliLabel: `${idx + 1} آذر`,
      created: (idx % 3) + 1,
      completed: (idx % 2) + 1,
      total: (idx % 3) + (idx % 2) + 2,
    })),
    bitHealth: DEMO_BITS.map((b) => ({
      bitId: b.id,
      name: b.name,
      slug: b.slug,
      color: b.color,
      total: b.stats.total,
      open: b.stats.active,
      completed: b.stats.completed,
      overdue: b.stats.overdue,
      blocked: b.stats.blocked,
      progress: b.stats.completionRate,
    })),
    bitNetwork: {
      nodes: DEMO_BITS.map((b) => ({
        id: b.id,
        name: b.name,
        slug: b.slug,
        color: b.color,
        open: b.stats.active,
        overdue: b.stats.overdue,
        blocked: b.stats.blocked,
        unassigned: 1,
        upcoming7Days: 2,
        progress: b.stats.completionRate,
      })),
      edges: [
        {
          fromBitId: "c-bitchallenge",
          toBitId: "c-bitmedia",
          fromBitName: "BitChallenge",
          toBitName: "BitMedia",
          depCount: 2,
          blockedCount: 0,
          sharedProjectCount: 1,
          sampleTitles: ["ساخت تیزر ۶۰ ثانیه‌ای مسابقه الگوریتم", "پوستر اصلی"],
        },
        {
          fromBitId: "c-bitlearn",
          toBitId: "c-bitmedia",
          fromBitName: "BitLearn",
          toBitName: "BitMedia",
          depCount: 1,
          blockedCount: 0,
          sharedProjectCount: 1,
          sampleTitles: ["کاور کارگاه مهندسی پرامپت"],
        },
      ],
    },
    workload: {
      scope: "association" as const,
      rows: [
        {
          userId: "u-ali",
          fullName: "علی رضایی",
          avatarColor: "#D97706",
          completedCount: 7,
          inProgressCount: 4,
          overdueCount: 0,
          blockedOrPausedCount: 0,
          otherBitsActiveCount: 1,
          otherBitsOverdueCount: 0,
          totalActiveCount: 5,
          totalOverdueCount: 0,
          isOverloaded: false,
        },
        {
          userId: "u-sara",
          fullName: "سارا محمدی",
          avatarColor: "#0D9488",
          completedCount: 9,
          inProgressCount: 3,
          overdueCount: 0,
          blockedOrPausedCount: 0,
          otherBitsActiveCount: 1,
          otherBitsOverdueCount: 0,
          totalActiveCount: 4,
          totalOverdueCount: 0,
          isOverloaded: false,
        },
        {
          userId: "u-niloofar",
          fullName: "نیلوفر راد",
          avatarColor: "#64748B",
          completedCount: 5,
          inProgressCount: 2,
          overdueCount: 1,
          blockedOrPausedCount: 1,
          otherBitsActiveCount: 0,
          otherBitsOverdueCount: 0,
          totalActiveCount: 2,
          totalOverdueCount: 1,
          isOverloaded: false,
        },
      ],
    },
  };
}
