import { expandBitWork } from "./bit-work-progress";
import { systemTerms } from "@/db/system-schema";
import { withinPeriod } from "./period";
import { eq, isNull } from "drizzle-orm";
import { systemDb } from "@/db/system-db";
import {
  circleMemberships,
  circleRoles,
  collaborations,
  eventTasks,
  prerequisites,
  roleMembers,
  standaloneTasks,
  systemUsers,
  taskRequests,
} from "@/db/system-schema";
import {
  computeEventCriticalPath,
  type CriticalPathTaskInput,
} from "./critical-path";
import type { TaskStatus } from "./constants";
import { formatJalali, formatRelativeJalali } from "./jalali";
import { listMeetingsForUser } from "./system-meetings";
import {
  getAssociationRoot,
  getVisibleCirclesForUser,
  isSystemSecretary,
} from "./system-permissions";
import { isMemberOverloaded } from "./task-rules";
import type { DrillLeafTask, DrillNode, PowerBiTree } from "./powerbi-types";
import type { MemberWorkloadRow } from "./workload-analytics";

export type DashboardRoleView =
  | "secretary"
  | "head_of_bit"
  | "coordinator"
  | "mentor"
  | "bit_member"
  | "association_member";

export type DashboardWorkloadScope = "association" | "bits" | "event" | "mentor";

export interface ScopedDashboardTask {
  id: string;
  kind: "event" | "standalone";
  title: string;
  eventId: string | null;
  eventTitle: string;
  bitId: string | null;
  bitName: string;
  bitSlug: string | null;
  bitColor: string;
  roleId: string | null;
  assigneeId: string | null;
  assigneeName: string | null;
  status: "in_progress" | "unassigned" | "paused" | "completed" | "cancelled";
  durationDays?: number | null;
  dueAt: string | null;
  createdAt: string;
  completedAt: string | null;
  hasPendingRequest: boolean;
  pendingRequestKind: "pause" | "withdrawal" | null;
  pendingRequestReason: string | null;
  href: string;
}

const BIT_COLORS: Record<string, string> = {
  bitmedia: "#EC4899",
  bitchallenge: "#254EDB",
  bitlearn: "#0D9488",
  bitroad: "#D97706",
  bitalk: "#7C3AED",
  zerobit: "#475569",
};

const AVATAR_PALETTE = [
  "#254EDB",
  "#0D9488",
  "#D97706",
  "#4F46E5",
  "#EC4899",
  "#7C3AED",
];

function bitColorOf(slug: string | null | undefined): string {
  return BIT_COLORS[(slug ?? "").toLowerCase()] ?? "#254EDB";
}

function toLegacyStatus(
  st: ScopedDashboardTask["status"],
  hasPendingReq: boolean
): TaskStatus {
  if (st === "completed") return "completed";
  if (st === "cancelled") return "cancelled";
  if (st === "paused") return "blocked";
  if (hasPendingReq) return "pause_requested";
  return "in_progress";
}

function buildHeatmapAndVelocity(
  tasks: ScopedDashboardTask[],
  now: Date
): {
  velocity: Array<{ weekLabel: string; created: number; completed: number }>;
  heatmap: Array<{
    dateKey: string;
    jalaliLabel: string;
    created: number;
    completed: number;
    total: number;
  }>;
} {
  const dayMs = 86_400_000;
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  const createdByDay = new Map<string, number>();
  const completedByDay = new Map<string, number>();

  for (const t of tasks) {
    const cKey = t.createdAt.slice(0, 10);
    createdByDay.set(cKey, (createdByDay.get(cKey) ?? 0) + 1);
    if (t.completedAt) {
      const dKey = t.completedAt.slice(0, 10);
      completedByDay.set(dKey, (completedByDay.get(dKey) ?? 0) + 1);
    }
  }

  const heatmap: Array<{
    dateKey: string;
    jalaliLabel: string;
    created: number;
    completed: number;
    total: number;
  }> = [];

  for (let i = 83; i >= 0; i--) {
    const d = new Date(todayStart.getTime() - i * dayMs);
    const dateKey = d.toISOString().slice(0, 10);
    const created = createdByDay.get(dateKey) ?? 0;
    const completed = completedByDay.get(dateKey) ?? 0;
    heatmap.push({
      dateKey,
      jalaliLabel: formatJalali(d, "short"),
      created,
      completed,
      total: created + completed,
    });
  }

  const velocity: Array<{ weekLabel: string; created: number; completed: number }> = [];
  for (let w = 5; w >= 0; w--) {
    const wEnd = new Date(todayStart.getTime() - w * 7 * dayMs);
    const wStart = new Date(wEnd.getTime() - 6 * dayMs);
    const startMs = wStart.getTime();
    const endMs = wEnd.getTime() + dayMs - 1;
    let created = 0;
    let completed = 0;
    for (const t of tasks) {
      const cm = new Date(t.createdAt).getTime();
      if (cm >= startMs && cm <= endMs) created += 1;
      if (t.completedAt) {
        const dm = new Date(t.completedAt).getTime();
        if (dm >= startMs && dm <= endMs) completed += 1;
      }
    }
    velocity.push({
      weekLabel: formatJalali(wStart, "short"),
      created,
      completed,
    });
  }

  return { velocity, heatmap };
}

function buildDrillLeaf(t: ScopedDashboardTask, now: Date): DrillLeafTask {
  const rel = formatRelativeJalali(t.dueAt, now);
  return {
    id: t.id,
    title: t.title,
    bitName: t.bitName || t.eventTitle,
    bitColor: t.bitColor,
    status: toLegacyStatus(t.status, t.hasPendingRequest),
    assigneeName: t.assigneeName,
    deadlineLabel: rel.label,
    isOverdue:
      t.status !== "completed" &&
      t.status !== "cancelled" &&
      rel.isOverdue,
    reason: t.pendingRequestReason,
    href: t.href,
  };
}

export async function getDashboardDataForUser(
  actorId: string,
  options?: { termId?: string | null; now?: Date }
) {
  const now = options?.now ?? new Date();
  const nowMs = now.getTime();
  const termId = options?.termId ?? null;
  const period = termId ? (await systemDb.select().from(systemTerms).where(eq(systemTerms.id,termId)))[0] : undefined;

  const [
    root,
    isSec,
    entries,
    allUsers,
    activeMemberships,
    allRoles,
    allRoleMembers,
    rawEventTasks,
    rawStandalone,
    pendingReqs,
    allCollabs,
    allPrereqs,
    upcomingMeetings,
  ] = await Promise.all([
    getAssociationRoot(),
    isSystemSecretary(actorId),
    getVisibleCirclesForUser(actorId),
    systemDb
      .select({
        id: systemUsers.id,
        fullName: systemUsers.fullName,
        isActive: systemUsers.isActive,
      })
      .from(systemUsers),
    systemDb
      .select()
      .from(circleMemberships)
      .where(isNull(circleMemberships.leftAt)),
    systemDb.select().from(circleRoles),
    systemDb
      .select()
      .from(roleMembers)
      .where(isNull(roleMembers.leftAt)),
    systemDb
      .select()
      .from(eventTasks)
      .where(isNull(eventTasks.deletedAt)),
    systemDb
      .select()
      .from(standaloneTasks)
      .where(isNull(standaloneTasks.deletedAt)),
    systemDb
      .select()
      .from(taskRequests)
      .where(eq(taskRequests.status, "pending")),
    systemDb.select().from(collaborations),
    systemDb.select().from(prerequisites),
    listMeetingsForUser(actorId, { from: now.toISOString() }).catch(() => []),
  ]);

  const userMap = new Map(allUsers.map((u) => [u.id, u]));
  const entryMap = new Map(entries.map((e) => [e.circle.id, e]));
  const allCircles = entries.map((e) => e.circle);
  const circleMap = new Map(allCircles.map((c) => [c.id, c]));
  const roleMap = new Map(allRoles.map((r) => [r.id, r]));

  const bitCircles = allCircles.filter((c) => c.kind === "bit" && c.status === "active");
  const ownedBits = entries.filter(
    (e) => e.circle.kind === "bit" && e.permissions.canManageCircle
  );
  const isBitHead = ownedBits.length > 0;
  const isFullCoreLeader = isSec || isBitHead;

  const ownedEventEntries = entries.filter(
    (e) =>
      (e.circle.kind === "event" || e.circle.kind === "workgroup") &&
      e.permissions.canManageCircle
  );
  const mentoredRoles = allRoles.filter((r) => {
    const entry = entryMap.get(r.circleId);
    return (
      r.mentorId === actorId &&
      Boolean(entry?.isMember || entry?.permissions.canView)
    );
  });
  const mentoredRoleIdSet = new Set(mentoredRoles.map((r) => r.id));

  const memberCircleIds = new Set(
    entries
      .filter((e) => e.isMember && e.circle.kind !== "association")
      .map((e) => e.circle.id)
  );
  const hasPersonalTasks =
    rawEventTasks.some((t) => t.assigneeId === actorId) ||
    rawStandalone.some((t) => t.assigneeId === actorId);

  const roleView: DashboardRoleView = isSec
    ? "secretary"
    : isBitHead
      ? "head_of_bit"
      : ownedEventEntries.length > 0
        ? "coordinator"
        : mentoredRoles.length > 0
          ? "mentor"
          : memberCircleIds.size > 0 || hasPersonalTasks
            ? "bit_member"
            : "association_member";

  const pendingReqByTask = new Map<
    string,
    { kind: "pause" | "withdrawal"; reason: string }
  >();
  for (const r of pendingReqs) {
    pendingReqByTask.set(r.taskId, { kind: r.kind, reason: r.reason });
  }

  const findParentBit = (circleId: string | null) => {
    let curId = circleId;
    const seen = new Set<string>();
    while (curId && !seen.has(curId)) {
      seen.add(curId);
      const c = circleMap.get(curId);
      if (!c) break;
      if (c.kind === "bit") return c;
      curId = c.parentId;
    }
    return undefined;
  };

  // Term matching for event circles (null termId kept visible across terms)
  const matchesTerm = (c: { termId: string | null }) => {
    return !termId || c.termId === termId;
  };

  const canEnterEvent = (eventId: string) =>
    isFullCoreLeader
      ? isSec || Boolean(entryMap.get(eventId)?.permissions.canView)
      : Boolean(entryMap.get(eventId)?.permissions.canView);

  const canEnterBit = (bitId: string) => {
    if (isSec) return true;
    const bitEntry = entryMap.get(bitId);
    if (bitEntry?.permissions.canView) return true;
    return entries.some(
      (e) =>
        (e.circle.kind === "event" || e.circle.kind === "workgroup") &&
        e.circle.parentId === bitId &&
        e.permissions.canView
    );
  };

  // Build normalized candidate event tasks & standalone tasks
  const allHydratedEventTasks: ScopedDashboardTask[] = rawEventTasks
    .filter((t) => {
      const ev = circleMap.get(t.eventId);
      return ev ? matchesTerm(ev) : false;
    })
    .map((t) => {
      const ev = circleMap.get(t.eventId);
      const bit = findParentBit(t.eventId);
      const req = pendingReqByTask.get(t.id);
      const accessible = isSec || Boolean(entryMap.get(t.eventId)?.permissions.canView);
      return {
        id: t.id,
        kind: "event",
        title: t.title,
        eventId: t.eventId,
        eventTitle: ev?.title ?? "رویداد",
        bitId: bit?.id ?? null,
        bitName: bit?.title ?? ev?.title ?? "انجمن",
        bitSlug: bit?.slug ?? null,
        bitColor: bitColorOf(bit?.slug),
        roleId: t.roleId,
        assigneeId: t.assigneeId,
        assigneeName: t.assigneeId ? userMap.get(t.assigneeId)?.fullName ?? null : null,
        status: t.status,
        durationDays: t.durationDays,
        dueAt: t.dueAt,
        createdAt: t.createdAt,
        completedAt: t.completedAt,
        hasPendingRequest: Boolean(req),
        pendingRequestKind: req?.kind ?? null,
        pendingRequestReason: req?.reason ?? null,
        href: accessible ? `/events/${t.eventId}` : "/events",
      };
    });

  const allHydratedStandalone: ScopedDashboardTask[] = rawStandalone.filter(t=>!termId || withinPeriod(t.createdAt,period)).flatMap(parent => expandBitWork(parent).map((t) => {
    const bit = t.bitId ? circleMap.get(t.bitId) : undefined;
    return {
      id: t.id,
      kind: "standalone",
      title: t.title,
      eventId: null,
      eventTitle: bit ? `تسک تکی · ${bit.title}` : "تسک تکی انجمن",
      bitId: t.bitId,
      bitName: bit?.title ?? "انجمن (عمومی)",
      bitSlug: bit?.slug ?? null,
      bitColor: bitColorOf(bit?.slug),
      roleId: null,
      assigneeId: t.assigneeId,
      assigneeName: t.assigneeId ? userMap.get(t.assigneeId)?.fullName ?? null : null,
      status: t.status,
      dueAt: t.dueAt,
      createdAt: t.createdAt,
      completedAt: t.completedAt,
      hasPendingRequest: false,
      pendingRequestKind: null,
      pendingRequestReason: null,
      href: t.steps ? `/bit-work#work-${encodeURIComponent(parent.id)}` : `/tasks?focus=${encodeURIComponent(t.id)}`,
    };
  }));

  // Strict per-role scoping
  // Detailed rows follow each responsibility, even when the actor wears several hats.
  const ownedEventIdSet = new Set(ownedEventEntries.map(e => e.circle.id));
  const ownedBitIds = new Set(ownedBits.map(e => e.circle.id));
  const scopedTasks = [
    ...allHydratedEventTasks.filter(t => t.eventId && canEnterEvent(t.eventId) &&
      (entryMap.get(t.eventId)?.permissions.canManageCircle || t.assigneeId === actorId ||
       (t.roleId && mentoredRoleIdSet.has(t.roleId)))),
    ...allHydratedStandalone.filter(t => isSec || t.assigneeId === actorId ||
      (t.bitId && ownedBitIds.has(t.bitId))),
  ];
  // Only aggregated bit counts may cross the actor's scope.
  const summaryTasks = [...allHydratedEventTasks, ...allHydratedStandalone].filter(t => t.status !== "cancelled");
  const nonCancelled = scopedTasks.filter((t) => t.status !== "cancelled");
  const completedCount = nonCancelled.filter((t) => t.status === "completed").length;
  const pausedCount = nonCancelled.filter((t) => t.status === "paused").length;
  const unassignedCount = nonCancelled.filter((t) => t.status === "unassigned").length;
  const pauseReqCount = nonCancelled.filter((t) => t.hasPendingRequest).length;
  const openTasks = nonCancelled.filter((t) => t.status !== "completed");
  const overdueCount = openTasks.filter(
    (t) => t.dueAt && new Date(t.dueAt).getTime() < nowMs
  ).length;
  const attentionSet = new Set(
    openTasks
      .filter(
        (t) =>
          t.status === "paused" || t.status === "unassigned" || t.hasPendingRequest
      )
      .map((t) => t.id)
  );

  const kpis = {
    total: nonCancelled.length,
    open: openTasks.length,
    completed: completedCount,
    overdue: overdueCount,
    attentionNeeded: attentionSet.size,
    pauseRequested: pauseReqCount,
    blocked: pausedCount,
    unassigned: unassignedCount,
    completionRate:
      nonCancelled.length === 0
        ? 0
        : Math.round((completedCount / nonCancelled.length) * 100),
  };

  // Visible Event Circles for EventProgressChart
  const eventCirclesInScope = allCircles
    .filter((c) => (c.kind === "event" || c.kind === "workgroup") && matchesTerm(c))
    .filter((c) => {
      if (isFullCoreLeader) return canEnterEvent(c.id);
      if (roleView === "coordinator") return ownedEventIdSet.has(c.id);
      if (roleView === "mentor") {
        return allRoles.some(
          (r) => r.circleId === c.id && mentoredRoleIdSet.has(r.id)
        );
      }
      if (roleView === "bit_member") {
        return (
          Boolean(entryMap.get(c.id)?.permissions.canView) ||
          scopedTasks.some((t) => t.eventId === c.id)
        );
      }
      return false;
    });

  const scopedTaskIdSet = new Set(scopedTasks.map((t) => t.id));
  const scopedPrereqs = allPrereqs.filter(
    (p) => scopedTaskIdSet.has(p.taskId) && scopedTaskIdSet.has(p.requiresId)
  );

  const events = eventCirclesInScope.map((ev) => {
    const parentBit = findParentBit(ev.id);
    const evTasks = scopedTasks.filter(
      (t) => t.eventId === ev.id && t.status !== "cancelled"
    );
    const completed = evTasks.filter((t) => t.status === "completed").length;
    const open = evTasks.length - completed;
    const blocked = evTasks.filter((t) => t.status === "paused").length;
    const progress =
      evTasks.length === 0 ? 0 : Math.round((completed / evTasks.length) * 100);
    const evCollabs = allCollabs.filter((col) => col.eventId === ev.id);
    const bitNamesSet = new Set<string>();
    if (parentBit) bitNamesSet.add(parentBit.title);
    for (const col of evCollabs) {
      const prov = circleMap.get(col.providingBitId);
      if (prov) bitNamesSet.add(prov.title);
    }

    const cpInputs: CriticalPathTaskInput[] = evTasks.map((t) => ({
      id: t.id,
      title: t.title,
      bitId: t.bitId ?? ev.id,
      bitName: t.bitName,
      bitColor: t.bitColor,
      status: toLegacyStatus(t.status, t.hasPendingRequest),
      priority: "normal",
      assigneeName: t.assigneeName,
      durationDays: t.durationDays,
      deadline: t.dueAt,
      createdAt: t.createdAt,
      isOverdue: Boolean(
        t.dueAt && t.status !== "completed" && new Date(t.dueAt).getTime() < nowMs
      ),
    }));
    const evTaskSet = new Set(evTasks.map((t) => t.id));
    const cpEdges = scopedPrereqs
      .filter((p) => evTaskSet.has(p.taskId) && evTaskSet.has(p.requiresId))
      .map((p) => ({ fromTaskId: p.requiresId, toTaskId: p.taskId }));

    const analysis = computeEventCriticalPath({
      event: {
        id: ev.id,
        name: ev.title,
        color: bitColorOf(parentBit?.slug),
        description: ev.description,
        targetDate: null,
      },
      tasks: cpInputs,
      edges: cpEdges,
      now,
    });

    return {
      tagId: ev.id,
      name: ev.title,
      color: bitColorOf(parentBit?.slug),
      isShared: evCollabs.length > 0,
      total: evTasks.length,
      completed,
      open,
      blocked,
      progress,
      bitNames: Array.from(bitNamesSet),
      targetDate: null,
      healthScore: analysis.healthScore,
      healthStatus: analysis.healthStatus,
      healthLabel: analysis.healthLabel,
      criticalPathLength: analysis.criticalPathIds.length,
      canEnter: canEnterEvent(ev.id),
      href: canEnterEvent(ev.id) ? `/events/${ev.id}` : "/events",
    };
  });

  // Cross-Bit Network & Bit Health (ONLY for Secretary & Head of Bit!)
  const bitHealth = isFullCoreLeader
    ? bitCircles.map((b) => {
        const bTasks = summaryTasks.filter((t) => t.bitId === b.id);
        const bCompleted = bTasks.filter((t) => t.status === "completed").length;
        const bOpen = bTasks.length - bCompleted;
        const bOverdue = bTasks.filter(
          (t) =>
            t.dueAt &&
            t.status !== "completed" &&
            new Date(t.dueAt).getTime() < nowMs
        ).length;
        const bBlocked = bTasks.filter((t) => t.status === "paused").length;
        return {
          bitId: b.id,
          name: b.title,
          slug: b.slug || b.id,
          color: bitColorOf(b.slug),
          total: bTasks.length,
          open: bOpen,
          completed: bCompleted,
          overdue: bOverdue,
          blocked: bBlocked,
          progress:
            bTasks.length === 0 ? 0 : Math.round((bCompleted / bTasks.length) * 100),
          canEnter: canEnterBit(b.id),
          href: canEnterBit(b.id) ? `/bits/${b.slug || b.id}` : "/bits",
        };
      })
    : [];

  let bitNetwork: {
    nodes: Array<{
      id: string;
      name: string;
      slug: string;
      color: string;
      open: number;
      overdue: number;
      blocked: number;
      unassigned: number;
      upcoming7Days: number;
      progress: number;
      href: string;
    }>;
    edges: Array<{
      fromBitId: string;
      toBitId: string;
      fromBitName: string;
      toBitName: string;
      depCount: number;
      blockedCount: number;
      sharedProjectCount: number;
      sampleTitles: string[];
    }>;
  } | null = null;

  if (isFullCoreLeader) {
    const upcomingLimit = nowMs + 7 * 86_400_000;
    const nodes = bitCircles.map((b) => {
      const bTasks = summaryTasks.filter((t) => t.bitId === b.id);
      const bCompleted = bTasks.filter((t) => t.status === "completed").length;
      const bOpen = bTasks.filter((t) => t.status !== "completed");
      const canAccess = canEnterBit(b.id);
      return {
        id: b.id,
        name: b.title,
        slug: b.slug || b.id,
        color: bitColorOf(b.slug),
        open: bOpen.length,
        overdue: bOpen.filter(
          (t) => t.dueAt && new Date(t.dueAt).getTime() < nowMs
        ).length,
        blocked: bOpen.filter((t) => t.status === "paused").length,
        unassigned: bOpen.filter((t) => t.status === "unassigned").length,
        upcoming7Days: bOpen.filter((t) => {
          if (!t.dueAt) return false;
          const m = new Date(t.dueAt).getTime();
          return m >= nowMs && m <= upcomingLimit;
        }).length,
        progress:
          bTasks.length === 0 ? 0 : Math.round((bCompleted / bTasks.length) * 100),
        href: canAccess ? `/bits/${b.slug || b.id}` : "/bits",
      };
    });

    const edgeMap = new Map<
      string,
      {
        fromBitId: string;
        toBitId: string;
        fromBitName: string;
        toBitName: string;
        depCount: number;
        blockedCount: number;
        sharedProjectCount: number;
        sampleTitles: string[];
      }
    >();

    for (const col of allCollabs) {
      const reqBit = circleMap.get(col.requestingBitId);
      const provBit = circleMap.get(col.providingBitId);
      if (!reqBit || !provBit) continue;
      const key = `${reqBit.id}->${provBit.id}`;
      const existing = edgeMap.get(key) ?? {
        fromBitId: reqBit.id,
        toBitId: provBit.id,
        fromBitName: reqBit.title,
        toBitName: provBit.title,
        depCount: 0,
        blockedCount: 0,
        sharedProjectCount: 0,
        sampleTitles: [],
      };
      existing.sharedProjectCount += 1;
      if (canEnterEvent(col.eventId) && existing.sampleTitles.length < 3) {
        existing.sampleTitles.push(col.description.slice(0, 50));
      }
      edgeMap.set(key, existing);
    }

    const taskById = new Map(scopedTasks.map((t) => [t.id, t]));
    for (const p of scopedPrereqs) {
      const t = taskById.get(p.taskId);
      const req = taskById.get(p.requiresId);
      if (!t?.bitId || !req?.bitId || t.bitId === req.bitId) continue;
      const key = `${req.bitId}->${t.bitId}`;
      const existing = edgeMap.get(key) ?? {
        fromBitId: req.bitId,
        toBitId: t.bitId,
        fromBitName: req.bitName,
        toBitName: t.bitName,
        depCount: 0,
        blockedCount: 0,
        sharedProjectCount: 0,
        sampleTitles: [],
      };
      existing.depCount += 1;
      if (req.status !== "completed") existing.blockedCount += 1;
      if (existing.sampleTitles.length < 3) existing.sampleTitles.push(req.title);
      edgeMap.set(key, existing);
    }

    bitNetwork = { nodes, edges: Array.from(edgeMap.values()) };
  }

  // Bottlenecks (for Secretary, Head of Bit, Coordinator, Mentor ONLY)
  const isManagerOrMentor =
    isFullCoreLeader || roleView === "coordinator" || roleView === "mentor";
  const bottlenecks = {
    breakdown: isManagerOrMentor
      ? [
          {
            key: "paused",
            label: "متوقف‌شده",
            kind: "block" as const,
            count: pausedCount,
          },
          {
            key: "pending",
            label: "درخواست وقفه / انصراف باز",
            kind: "pause" as const,
            count: pauseReqCount,
          },
          {
            key: "unassigned",
            label: "بدون مسئول",
            kind: "pause" as const,
            count: unassignedCount,
          },
          {
            key: "cancelled",
            label: "لغوشده",
            kind: "cancel" as const,
            count: scopedTasks.filter((t) => t.status === "cancelled").length,
          },
        ].filter((b) => b.count > 0)
      : [],
    topBlockingTasks: [] as Array<{
      id: string;
      title: string;
      bitName: string;
      bitColor: string;
      status: string;
      dependentsCount: number;
      assigneeName: string | null;
      href: string;
    }>,
  };

  if (isManagerOrMentor) {
    const blockerCounts = new Map<string, number>();
    const taskById = new Map(scopedTasks.map((t) => [t.id, t]));
    for (const p of scopedPrereqs) {
      const target = taskById.get(p.taskId);
      const blocker = taskById.get(p.requiresId);
      if (
        !target ||
        !blocker ||
        target.status === "completed" ||
        target.status === "cancelled" ||
        blocker.status === "completed" ||
        blocker.status === "cancelled"
      ) {
        continue;
      }
      blockerCounts.set(blocker.id, (blockerCounts.get(blocker.id) ?? 0) + 1);
    }

    bottlenecks.topBlockingTasks = Array.from(blockerCounts.entries())
      .map(([taskId, dependentsCount]) => {
        const t = taskById.get(taskId)!;
        return {
          id: t.id,
          title: t.title,
          bitName: t.bitName,
          bitColor: t.bitColor,
          status: t.status,
          dependentsCount,
          assigneeName: t.assigneeName,
          href: t.href,
        };
      })
      .sort((a, b) => b.dependentsCount - a.dependentsCount)
      .slice(0, 6);
  }

  // Workload (for Secretary, Head of Bit, Coordinator, Mentor ONLY)
  let workload: {
    scope: DashboardWorkloadScope;
    rows: MemberWorkloadRow[];
  } | null = null;

  if (isManagerOrMentor) {
    const scope: DashboardWorkloadScope = isFullCoreLeader
      ? "association"
      : roleView === "coordinator"
        ? "event"
        : "mentor";

    const targetUserIds = new Set<string>();
    if (isFullCoreLeader) {
      for (const u of allUsers) {
        if (u.isActive) targetUserIds.add(u.id);
      }
    } else if (roleView === "coordinator") {
      for (const ev of ownedEventEntries) {
        targetUserIds.add(ev.circle.ownerId);
        for (const m of activeMemberships) {
          if (m.circleId === ev.circle.id) targetUserIds.add(m.userId);
        }
      }
    } else if (roleView === "mentor") {
      for (const rm of allRoleMembers) {
        if (mentoredRoleIdSet.has(rm.roleId)) targetUserIds.add(rm.userId);
      }
      for (const t of scopedTasks) {
        if (t.assigneeId) targetUserIds.add(t.assigneeId);
      }
    }

    const activeAllNonCancelled = [
      ...allHydratedEventTasks,
      ...allHydratedStandalone,
    ].filter((t) => t.status !== "cancelled");

    const rows: MemberWorkloadRow[] = Array.from(targetUserIds)
      .filter((uid) => userMap.get(uid)?.isActive)
      .map((uid, idx) => {
        const u = userMap.get(uid)!;
        const inScope = nonCancelled.filter((t) => t.assigneeId === uid);
        const completed = inScope.filter((t) => t.status === "completed").length;
        const paused = inScope.filter(
          (t) => t.status === "paused" || t.hasPendingRequest
        ).length;
        const inProg = inScope.filter(
          (t) => t.status === "in_progress" && !t.hasPendingRequest
        ).length;
        const overdue = inScope.filter(
          (t) =>
            t.dueAt &&
            t.status !== "completed" &&
            new Date(t.dueAt).getTime() < nowMs
        ).length;

        const scopedIdsForUser = new Set(inScope.map((t) => t.id));
        const outsideTasks = isFullCoreLeader
          ? []
          : activeAllNonCancelled.filter(
              (t) =>
                t.assigneeId === uid &&
                t.status !== "completed" &&
                !scopedIdsForUser.has(t.id)
            );
        const otherActive = outsideTasks.length;
        const otherOverdue = outsideTasks.filter(
          (t) => t.dueAt && new Date(t.dueAt).getTime() < nowMs
        ).length;

        const totalActive = inProg + paused + otherActive;
        const totalOverdue = overdue + otherOverdue;

        return {
          userId: uid,
          fullName: u.fullName,
          avatarColor: AVATAR_PALETTE[idx % AVATAR_PALETTE.length],
          completedCount: completed,
          inProgressCount: inProg,
          overdueCount: overdue,
          blockedOrPausedCount: paused,
          otherBitsActiveCount: otherActive,
          otherBitsOverdueCount: otherOverdue,
          totalActiveCount: totalActive,
          totalOverdueCount: totalOverdue,
          isOverloaded: isMemberOverloaded(totalActive, totalOverdue),
        };
      })
      .filter(
        (r) =>
          r.completedCount > 0 ||
          r.inProgressCount > 0 ||
          r.blockedOrPausedCount > 0 ||
          r.otherBitsActiveCount > 0
      )
      .sort(
        (a, b) =>
          b.totalActiveCount +
          b.totalOverdueCount -
          (a.totalActiveCount + a.totalOverdueCount)
      );

    workload = { scope, rows };
  }

  // PowerBI Multi-Level Drilldown Tree
  const statusBuckets = (
    tasksSubset: ScopedDashboardTask[],
    prefixKey: string,
    targetHref: string
  ) => {
    const groups: Array<{
      key: string;
      label: string;
      color: string;
      list: ScopedDashboardTask[];
    }> = [
      {
        key: "in_progress",
        label: "در حال انجام",
        color: "#254EDB",
        list: tasksSubset.filter(
          (t) => t.status === "in_progress" && !t.hasPendingRequest
        ),
      },
      {
        key: "attention",
        label: "متوقف / نیازمند توجه",
        color: "#D97706",
        list: tasksSubset.filter(
          (t) =>
            t.status === "paused" ||
            t.status === "unassigned" ||
            t.hasPendingRequest
        ),
      },
      {
        key: "completed",
        label: "تکمیل‌شده",
        color: "#059669",
        list: tasksSubset.filter((t) => t.status === "completed"),
      },
    ];

    const nodes: DrillNode[] = [];
    const level2Entries: Record<
      string,
      { title: string; subtitle: string; targetHref: string; tasks: DrillLeafTask[] }
    > = {};

    for (const g of groups) {
      if (g.list.length === 0) continue;
      nodes.push({
        key: g.key,
        label: g.label,
        count: g.list.length,
        color: g.color,
        targetHref,
      });
      level2Entries[`${prefixKey}::${g.key}`] = {
        title: g.label,
        subtitle: `${g.list.length} تسک ثبت‌شده`,
        targetHref,
        tasks: g.list.map((t) => buildDrillLeaf(t, now)),
      };
    }

    return { nodes, level2Entries };
  };

  const powerBi: PowerBiTree = {
    rootTitle: isFullCoreLeader
      ? `ساختار ${root?.title ?? "بیتوک"}`
      : roleView === "coordinator"
        ? "رویدادهای تحت مدیریت"
        : roleView === "mentor"
          ? "نقش‌های تحت منتورینگ"
          : "تسک‌ها و فعالیت‌های من",
    level0: [],
    level1ByKey: {},
    level2ByCompositeKey: {},
  };

  if (isFullCoreLeader) {
    for (const b of bitCircles) {
      const bTasks = summaryTasks.filter((t) => t.bitId === b.id);
      const bCompleted = bTasks.filter((t) => t.status === "completed").length;
      const bHref = canEnterBit(b.id) ? `/bits/${b.slug || b.id}` : "/bits";
      powerBi.level0.push({
        key: b.id,
        label: b.title,
        count: bTasks.length,
        secondaryCount: bCompleted,
        secondaryLabel: "تکمیل",
        color: bitColorOf(b.slug),
        targetHref: bHref,
      });

      const bitEvents = eventCirclesInScope.filter((ev) => ev.parentId === b.id);
      const l1Nodes: DrillNode[] = [];

      for (const ev of bitEvents) {
        const evTasks = nonCancelled.filter((t) => t.eventId === ev.id);
        const evHref = canEnterEvent(ev.id) ? `/events/${ev.id}` : "/events";
        l1Nodes.push({
          key: ev.id,
          label: ev.title,
          count: evTasks.length,
          secondaryCount: evTasks.filter((t) => t.status === "completed").length,
          secondaryLabel: "تکمیل",
          color: bitColorOf(b.slug),
          targetHref: evHref,
        });
        powerBi.level2ByCompositeKey[`${b.id}::${ev.id}`] = {
          title: ev.title,
          subtitle: `زیرمجموعه ${b.title}`,
          targetHref: evHref,
          tasks: evTasks.map((t) => buildDrillLeaf(t, now)),
        };
      }

      const bitStandalone = nonCancelled.filter(t => t.bitId === b.id).filter((t) => t.kind === "standalone");
      if (bitStandalone.length > 0) {
        l1Nodes.push({
          key: `standalone-${b.id}`,
          label: "تسک‌های تکی بیت",
          count: bitStandalone.length,
          color: "#475569",
          targetHref: `/tasks?bitId=${b.id}`,
        });
        powerBi.level2ByCompositeKey[`${b.id}::standalone-${b.id}`] = {
          title: `تسک‌های تکی ${b.title}`,
          subtitle: "خارج از رویدادها",
          targetHref: `/tasks?bitId=${b.id}`,
          tasks: bitStandalone.map((t) => buildDrillLeaf(t, now)),
        };
      }

      powerBi.level1ByKey[b.id] = {
        title: b.title,
        targetHref: bHref,
        nodes: l1Nodes,
      };
    }

    // Association-level independent events or standalone tasks
    const assocEvents = eventCirclesInScope.filter((ev) => !findParentBit(ev.id));
    if (assocEvents.length > 0) {
      const assocTasks = nonCancelled.filter((t) =>
        assocEvents.some((ev) => ev.id === t.eventId)
      );
      powerBi.level0.push({
        key: "assoc-events",
        label: "رویدادهای مستقل انجمن",
        count: assocTasks.length,
        color: "#0F766E",
        targetHref: "/events",
      });
      const l1Nodes: DrillNode[] = assocEvents.map((ev) => {
        const evTasks = assocTasks.filter((t) => t.eventId === ev.id);
        const evHref = canEnterEvent(ev.id) ? `/events/${ev.id}` : "/events";
        powerBi.level2ByCompositeKey[`assoc-events::${ev.id}`] = {
          title: ev.title,
          subtitle: "رویداد مستقل سطح انجمن",
          targetHref: evHref,
          tasks: evTasks.map((t) => buildDrillLeaf(t, now)),
        };
        return {
          key: ev.id,
          label: ev.title,
          count: evTasks.length,
          color: "#0F766E",
          targetHref: evHref,
        };
      });
      powerBi.level1ByKey["assoc-events"] = {
        title: "رویدادهای مستقل انجمن",
        targetHref: "/events",
        nodes: l1Nodes,
      };
    }
  } else if (roleView === "coordinator") {
    for (const evEntry of ownedEventEntries) {
      const ev = evEntry.circle;
      if (!matchesTerm(ev)) continue;
      const evTasks = nonCancelled.filter((t) => t.eventId === ev.id);
      const evHref = `/events/${ev.id}`;
      const pBit = findParentBit(ev.id);
      powerBi.level0.push({
        key: ev.id,
        label: ev.title,
        count: evTasks.length,
        secondaryCount: evTasks.filter((t) => t.status === "completed").length,
        secondaryLabel: "تکمیل",
        color: bitColorOf(pBit?.slug),
        targetHref: evHref,
      });
      const { nodes, level2Entries } = statusBuckets(evTasks, ev.id, evHref);
      powerBi.level1ByKey[ev.id] = {
        title: ev.title,
        targetHref: evHref,
        nodes,
      };
      Object.assign(powerBi.level2ByCompositeKey, level2Entries);
    }
  } else if (roleView === "mentor") {
    for (const r of mentoredRoles) {
      const rTasks = nonCancelled.filter((t) => t.roleId === r.id);
      const ev = circleMap.get(r.circleId);
      const evHref = `/events/${r.circleId}`;
      const pBit = findParentBit(r.circleId);
      powerBi.level0.push({
        key: r.id,
        label: ev ? `${r.title} (${ev.title})` : r.title,
        count: rTasks.length,
        secondaryCount: rTasks.filter((t) => t.status === "completed").length,
        secondaryLabel: "تکمیل",
        color: bitColorOf(pBit?.slug),
        targetHref: evHref,
      });
      const { nodes, level2Entries } = statusBuckets(rTasks, r.id, evHref);
      powerBi.level1ByKey[r.id] = {
        title: r.title,
        targetHref: evHref,
        nodes,
      };
      Object.assign(powerBi.level2ByCompositeKey, level2Entries);
    }
  } else if (roleView === "bit_member") {
    for (const ev of eventCirclesInScope) {
      const evTasks = nonCancelled.filter((t) => t.eventId === ev.id);
      if (evTasks.length === 0) continue;
      const evHref = `/events/${ev.id}`;
      const pBit = findParentBit(ev.id);
      powerBi.level0.push({
        key: ev.id,
        label: ev.title,
        count: evTasks.length,
        secondaryCount: evTasks.filter((t) => t.status === "completed").length,
        secondaryLabel: "تکمیل",
        color: bitColorOf(pBit?.slug),
        targetHref: evHref,
      });
      const { nodes, level2Entries } = statusBuckets(evTasks, ev.id, evHref);
      powerBi.level1ByKey[ev.id] = {
        title: ev.title,
        targetHref: evHref,
        nodes,
      };
      Object.assign(powerBi.level2ByCompositeKey, level2Entries);
    }
    const myStandalone = nonCancelled.filter((t) => t.kind === "standalone");
    if (myStandalone.length > 0) {
      powerBi.level0.push({
        key: "my-standalone",
        label: "تسک‌های تکی من",
        count: myStandalone.length,
        color: "#475569",
        targetHref: "/tasks?mine=true",
      });
      const { nodes, level2Entries } = statusBuckets(
        myStandalone,
        "my-standalone",
        "/tasks?mine=true"
      );
      powerBi.level1ByKey["my-standalone"] = {
        title: "تسک‌های تکی من",
        targetHref: "/tasks?mine=true",
        nodes,
      };
      Object.assign(powerBi.level2ByCompositeKey, level2Entries);
    }
  }

  const { velocity, heatmap } =
    roleView === "association_member"
      ? { velocity: [], heatmap: [] }
      : buildHeatmapAndVelocity(nonCancelled, now);

  // Non-confidential public overview for plain association members
  const publicOverview =
    roleView === "association_member"
      ? {
          associationName: root?.title ?? "بیتوک",
          associationDescription: root?.description ?? "",
          activeBitsCount: bitCircles.length,
          activeMembersCount: allUsers.filter((u) => u.isActive).length,
          upcomingMeetingsCount: upcomingMeetings.length,
          upcomingMeetings: upcomingMeetings.slice(0, 4).map((m) => ({
            id: m.id,
            title: m.title,
            startsAt: m.startsAt,
            location: m.location,
          })),
          bitDirectory: bitCircles.map((b) => ({
            id: b.id,
            name: b.title,
            description: b.description,
            color: bitColorOf(b.slug),
          })),
        }
      : null;

  return {
    roleView,
    generatedAt: now.toISOString(),
    kpis,
    powerBi,
    velocity,
    bottlenecks,
    events,
    heatmap,
    bitHealth,
    bitNetwork,
    workload,
    publicOverview,
    _scopedTasks: scopedTasks,
    _roleMap: roleMap,
  };
}

export async function getDashboardDrilldownTasks(
  actorId: string,
  params: { kind: string; value?: string | null; termId?: string | null }
) {
  const now = new Date();
  const nowMs = now.getTime();
  const data = await getDashboardDataForUser(actorId, {
    termId: params.termId,
    now,
  });

  const pool = data._scopedTasks;
  const nonCancelled = pool.filter((t) => t.status !== "cancelled");
  let matched: ScopedDashboardTask[] = [];

  switch (params.kind) {
    case "open":
      matched = nonCancelled.filter((t) => t.status !== "completed");
      break;
    case "overdue":
      matched = nonCancelled.filter(
        (t) =>
          t.status !== "completed" &&
          t.dueAt &&
          new Date(t.dueAt).getTime() < nowMs
      );
      break;
    case "attention":
      matched = nonCancelled.filter(
        (t) =>
          t.status === "paused" ||
          t.status === "unassigned" ||
          t.hasPendingRequest
      );
      break;
    case "completed":
      matched = nonCancelled.filter((t) => t.status === "completed");
      break;
    case "bit":
      matched = params.value
        ? nonCancelled.filter((t) => t.bitId === params.value)
        : [];
      break;
    case "tag":
      matched = params.value
        ? nonCancelled.filter((t) => t.eventId === params.value)
        : [];
      break;
    case "reason":
      if (params.value === "paused") {
        matched = nonCancelled.filter((t) => t.status === "paused");
      } else if (params.value === "pending") {
        matched = nonCancelled.filter((t) => t.hasPendingRequest);
      } else if (params.value === "unassigned") {
        matched = nonCancelled.filter((t) => t.status === "unassigned");
      } else if (params.value === "cancelled") {
        matched = pool.filter((t) => t.status === "cancelled");
      }
      break;
    case "member": {
      const allowedWorkloadIds = new Set(
        (data.workload?.rows ?? []).map((r) => r.userId)
      );
      if (params.value && (allowedWorkloadIds.has(params.value) || params.value === actorId)) {
        matched = nonCancelled.filter((t) => t.assigneeId === params.value);
      }
      break;
    }
    default:
      matched = [];
  }

  return matched.map((t) => ({
    id: t.id,
    kind: t.kind,
    title: t.title,
    bitId: t.bitId ?? "",
    bitName: t.bitName || t.eventTitle,
    bitColor: t.bitColor,
    eventId: t.eventId,
    eventTitle: t.eventTitle,
    assigneeId: t.assigneeId,
    assigneeName: t.assigneeName,
    status: toLegacyStatus(t.status, t.hasPendingRequest),
    blockReason: t.status === "paused" ? "متوقف‌شده" : null,
    blockedByTaskTitle: null,
    pauseReason: t.pendingRequestReason,
    cancelReason: t.status === "cancelled" ? "لغوشده" : null,
    relativeDeadline: formatRelativeJalali(t.dueAt, now),
    href: t.href,
  }));
}
