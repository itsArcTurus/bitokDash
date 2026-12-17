import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import {
  associationMemberships,
  bitMemberships,
  bits,
  tags,
  tasks,
  users,
} from "@/db/schema";
import { getAuthedContextWithPerms, jsonErr, jsonOk } from "@/lib/api-helpers";
import { getCategoryLabel, TASK_STATUS_META, type TaskStatus } from "@/lib/constants";
import {
  computeEventCriticalPath,
  type CriticalPathEdgeInput,
} from "@/lib/critical-path";
import { formatJalali, toLocalDateKey, toPersianDigits } from "@/lib/jalali";
import { getHydratedTasks, type HydratedTask } from "@/lib/task-queries";
import { computeAuthorizedWorkload } from "@/lib/workload-analytics";

interface DrillNode {
  key: string;
  label: string;
  count: number;
  secondaryCount?: number;
  secondaryLabel?: string;
  color: string;
  targetHref: string;
}

interface DrillLeafTask {
  id: string;
  title: string;
  bitName: string;
  bitColor: string;
  status: TaskStatus;
  assigneeName: string | null;
  deadlineLabel: string;
  isOverdue: boolean;
  reason?: string | null;
}

interface PowerBiTree {
  rootTitle: string;
  level0: DrillNode[];
  level1ByKey: Record<
    string,
    { title: string; targetHref: string; nodes: DrillNode[] }
  >;
  level2ByCompositeKey: Record<
    string,
    {
      title: string;
      subtitle: string;
      targetHref: string;
      tasks: DrillLeafTask[];
    }
  >;
}

function toLeafTask(t: HydratedTask): DrillLeafTask {
  return {
    id: t.id,
    title: t.title,
    bitName: t.bitName,
    bitColor: t.bitColor,
    status: t.status,
    assigneeName: t.assigneeName,
    deadlineLabel: t.relativeDeadline.label,
    isOverdue: t.relativeDeadline.isOverdue,
    reason:
      t.blockReason || t.blockedByTaskTitle || t.pauseReason || t.cancelReason,
  };
}

function buildStatusBreakdown(
  subset: HydratedTask[],
  bitIdParam: string | null,
  mineOnly = false
): {
  nodes: DrillNode[];
  leavesByStatus: Record<
    string,
    {
      title: string;
      subtitle: string;
      targetHref: string;
      tasks: DrillLeafTask[];
    }
  >;
} {
  const statuses: TaskStatus[] = [
    "in_progress",
    "pause_requested",
    "blocked",
    "completed",
    "cancelled",
  ];
  const nodes: DrillNode[] = [];
  const leavesByStatus: Record<
    string,
    {
      title: string;
      subtitle: string;
      targetHref: string;
      tasks: DrillLeafTask[];
    }
  > = {};

  for (const st of statuses) {
    const matched = subset.filter((t) => t.status === st);
    if (matched.length === 0) continue;

    const params = new URLSearchParams();
    if (bitIdParam) params.set("bitId", bitIdParam);
    if (mineOnly) params.set("mine", "true");
    const href = `/tasks${params.toString() ? `?${params.toString()}` : ""}`;

    nodes.push({
      key: st,
      label: TASK_STATUS_META[st].shortLabel,
      count: matched.length,
      secondaryCount: matched.filter((t) => t.relativeDeadline.isOverdue).length,
      secondaryLabel: "عقب‌افتاده",
      color: TASK_STATUS_META[st].dotColor,
      targetHref: href,
    });

    leavesByStatus[st] = {
      title: `وضعیت: ${TASK_STATUS_META[st].label}`,
      subtitle: `${toPersianDigits(matched.length)} تسک در این وضعیت`,
      targetHref: href,
      tasks: matched.map(toLeafTask),
    };
  }

  return { nodes, leavesByStatus };
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const ctx = await getAuthedContextWithPerms(searchParams.get("termId"));
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);

  const roleView = ctx.permissions.isSecretary
    ? "secretary"
    : ctx.permissions.coordinatedBitIds.length > 0
      ? "coordinator"
      : ctx.permissions.memberBitIds.length > 0
        ? "bit_member"
        : ctx.permissions.mentorBitIds.length > 0
          ? "mentor"
          : "association_member";

  const [rawAllTasks, assocBits, assocTags] = await Promise.all([
    getHydratedTasks({
      associationId: ctx.association.id,
      termId: ctx.activeTerm?.id,
    }),
    db.select().from(bits).where(eq(bits.associationId, ctx.association.id)),
    db.select().from(tags).where(eq(tags.associationId, ctx.association.id)),
  ]);

  const visibleTasks = rawAllTasks.filter((t) =>
    ctx.permissions.canViewTask(t, ctx.user.id)
  );
  // اعضای حلقه اصلی (دبیر، کوردینیتور، عضو حلقه اصلی) نمودارهای وضع کلی انجمن را می‌بینند
  const allTasks = ctx.permissions.canViewAssociationOverview
    ? rawAllTasks
    : visibleTasks;

  // 1. KPIs (exact same fields as /api/analytics/overview)
  const openTasks = allTasks.filter(
    (t) =>
      t.status === "in_progress" ||
      t.status === "pause_requested" ||
      t.status === "blocked"
  );
  const completedTasks = allTasks.filter((t) => t.status === "completed");
  const cancelledTasks = allTasks.filter((t) => t.status === "cancelled");
  const overdueTasks = openTasks.filter((t) => t.relativeDeadline.isOverdue);
  const pauseRequests = allTasks.filter((t) => t.status === "pause_requested");
  const blockedTasks = allTasks.filter((t) => t.status === "blocked");

  const nonCancelledTotal = allTasks.length - cancelledTasks.length;
  const completionRate =
    nonCancelledTotal <= 0
      ? 0
      : Math.round((completedTasks.length / nonCancelledTotal) * 100);

  const kpis = {
    total: allTasks.length,
    open: openTasks.length,
    completed: completedTasks.length,
    overdue: overdueTasks.length,
    attentionNeeded: pauseRequests.length + blockedTasks.length,
    pauseRequested: pauseRequests.length,
    blocked: blockedTasks.length,
    completionRate,
  };

  // 2. Role scoping for PowerBI / Velocity / Heatmap
  const coordBitSet = new Set(ctx.permissions.coordinatedBitIds);
  const scopedTasks =
    roleView === "coordinator"
      ? visibleTasks.filter((t) => coordBitSet.has(t.bitId))
      : visibleTasks;

  const scopedBits =
    roleView === "coordinator"
      ? assocBits.filter((b) => coordBitSet.has(b.id))
      : assocBits;

  // 3. PowerBI 3-level drill-down tree
  const level0: DrillNode[] = [];
  const level1ByKey: PowerBiTree["level1ByKey"] = {};
  const level2ByCompositeKey: PowerBiTree["level2ByCompositeKey"] = {};

  if (roleView === "coordinator") {
    const { nodes } = buildStatusBreakdown(scopedTasks, scopedBits[0]?.id ?? null);
    for (const stNode of nodes) {
      level0.push(stNode);
      const stTasks = scopedTasks.filter((t) => t.status === stNode.key);
      const byPriority: Array<{ key: string; label: string; color: string }> = [
        { key: "high", label: "اولویت زیاد", color: "#EA580C" },
        { key: "normal", label: "اولویت عادی", color: "#254EDB" },
        { key: "low", label: "اولویت کم", color: "#64748B" },
      ];
      const l1Nodes: DrillNode[] = [];
      for (const pr of byPriority) {
        const prTasks = stTasks.filter((t) => t.priority === pr.key);
        if (prTasks.length === 0) continue;
        l1Nodes.push({
          key: pr.key,
          label: pr.label,
          count: prTasks.length,
          color: pr.color,
          targetHref: stNode.targetHref,
        });
        level2ByCompositeKey[`${stNode.key}::${pr.key}`] = {
          title: `${stNode.label} · ${pr.label}`,
          subtitle: `${toPersianDigits(prTasks.length)} تسک در بیت‌های شما`,
          targetHref: stNode.targetHref,
          tasks: prTasks.map(toLeafTask),
        };
      }
      level1ByKey[stNode.key] = {
        title: `تفکیک اولویت در وضعیت «${stNode.label}»`,
        targetHref: stNode.targetHref,
        nodes: l1Nodes,
      };
    }
  } else {
    const mineOnly = roleView === "bit_member";
    for (const b of scopedBits) {
      const bt = scopedTasks.filter((t) => t.bitId === b.id);
      if (mineOnly && bt.length === 0) continue;
      const bitHref = mineOnly ? `/tasks?mine=true&bitId=${b.id}` : `/bits/${b.slug}`;
      level0.push({
        key: b.id,
        label: b.name,
        count: bt.length,
        secondaryCount: bt.filter((t) => t.relativeDeadline.isOverdue).length,
        secondaryLabel: "عقب‌افتاده",
        color: b.color,
        targetHref: bitHref,
      });

      const { nodes: statusNodes, leavesByStatus } = buildStatusBreakdown(
        bt,
        b.id,
        mineOnly
      );
      level1ByKey[b.id] = {
        title: `وضعیت تسک‌های ${b.name}`,
        targetHref: bitHref,
        nodes: statusNodes,
      };
      for (const [stKey, leaf] of Object.entries(leavesByStatus)) {
        level2ByCompositeKey[`${b.id}::${stKey}`] = leaf;
      }
    }
  }

  const powerBi: PowerBiTree = {
    rootTitle:
      roleView === "coordinator"
        ? `نمودار ستونی ${scopedBits.map((b) => b.name).join(" و ")}`
        : roleView === "bit_member"
          ? "نمودار ستونی تسک‌های من بر اساس بیت"
          : "نمودار ستونی بیت‌های انجمن",
    level0,
    level1ByKey,
    level2ByCompositeKey,
  };

  // 4. 6-Week Velocity
  const now = new Date();
  const completedScoped = scopedTasks.filter((t) => t.status === "completed");
  const velocity: Array<{
    weekLabel: string;
    created: number;
    completed: number;
  }> = [];

  for (let w = 5; w >= 0; w--) {
    const weekEnd = new Date(now);
    weekEnd.setHours(23, 59, 59, 999);
    weekEnd.setDate(now.getDate() - w * 7);
    const weekStart = new Date(weekEnd);
    weekStart.setDate(weekEnd.getDate() - 6);
    weekStart.setHours(0, 0, 0, 0);

    velocity.push({
      weekLabel: w === 0 ? "این هفته" : formatJalali(weekStart, "short"),
      created: scopedTasks.filter((t) => {
        const d = new Date(t.createdAt);
        return d >= weekStart && d <= weekEnd;
      }).length,
      completed: completedScoped.filter((t) => {
        if (!t.completedAt) return false;
        const d = new Date(t.completedAt);
        return d >= weekStart && d <= weekEnd;
      }).length,
    });
  }

  // 5. Bottlenecks (same logic as /api/analytics/bottlenecks)
  const reasonBuckets = new Map<
    string,
    { key: string; label: string; kind: "block" | "pause" | "cancel"; count: number }
  >();

  for (const t of allTasks) {
    if (t.status === "blocked") {
      const cat = t.blockCategory || "other";
      const key = `block:${cat}`;
      const cur = reasonBuckets.get(key) ?? {
        key,
        label: `توقف: ${getCategoryLabel("block", cat)}`,
        kind: "block" as const,
        count: 0,
      };
      cur.count++;
      reasonBuckets.set(key, cur);
    } else if (t.status === "pause_requested") {
      const cat = t.pauseCategory || "other";
      const key = `pause:${cat}`;
      const cur = reasonBuckets.get(key) ?? {
        key,
        label: `وقفه: ${getCategoryLabel("pause", cat)}`,
        kind: "pause" as const,
        count: 0,
      };
      cur.count++;
      reasonBuckets.set(key, cur);
    } else if (t.status === "cancelled") {
      const cat = t.cancelCategory || "other";
      const key = `cancel:${cat}`;
      const cur = reasonBuckets.get(key) ?? {
        key,
        label: `لغو: ${getCategoryLabel("cancel", cat)}`,
        kind: "cancel" as const,
        count: 0,
      };
      cur.count++;
      reasonBuckets.set(key, cur);
    }
  }

  const topBlockingTasks = allTasks
    .filter((t) => t.blockingDependentsCount > 0)
    .sort((a, b) => b.blockingDependentsCount - a.blockingDependentsCount)
    .slice(0, 6)
    .map((t) => ({
      id: t.id,
      title: t.title,
      bitName: t.bitName,
      bitColor: t.bitColor,
      status: t.status,
      dependentsCount: t.blockingDependentsCount,
      assigneeName: t.assigneeName,
    }));

  const bottlenecks = {
    breakdown: Array.from(reasonBuckets.values()).sort((a, b) => b.count - a.count),
    topBlockingTasks,
  };

  // 6. Events enriched with computeEventCriticalPath
  const events = assocTags.map((tag) => {
    const linked = allTasks.filter((t) =>
      t.tags.some((tg) => tg.id === tag.id)
    );
    const edges: CriticalPathEdgeInput[] = [];
    for (const t of linked) {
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
      tasks: linked.map((t) => ({
        ...t,
        isOverdue: t.relativeDeadline.isOverdue,
      })),
      edges,
      now,
    });

    return {
      tagId: tag.id,
      name: tag.name,
      color: tag.color,
      isShared: tag.bitId === null,
      total: analysis.stats.total,
      completed: analysis.stats.completed,
      open: analysis.stats.open,
      blocked: analysis.stats.blocked,
      progress: analysis.progress,
      bitNames: Array.from(new Set(linked.map((t) => t.bitName))),
      targetDate: tag.targetDate,
      healthScore: analysis.healthScore,
      healthStatus: analysis.healthStatus,
      healthLabel: analysis.healthLabel,
      criticalPathLength: analysis.criticalPathIds.length,
    };
  });

  // 7. 84-day Jalali heatmap
  const heatmapSource = roleView === "bit_member" ? scopedTasks : allTasks;
  const heatmapMap = new Map<
    string,
    {
      dateKey: string;
      jalaliLabel: string;
      created: number;
      completed: number;
      total: number;
    }
  >();

  for (let i = 83; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const key = toLocalDateKey(d);
    heatmapMap.set(key, {
      dateKey: key,
      jalaliLabel: formatJalali(d, "short"),
      created: 0,
      completed: 0,
      total: 0,
    });
  }

  for (const t of heatmapSource) {
    const ck = toLocalDateKey(t.createdAt);
    const ce = heatmapMap.get(ck);
    if (ce) {
      ce.created++;
      ce.total++;
    }
    if (t.completedAt) {
      const dk = toLocalDateKey(t.completedAt);
      const de = heatmapMap.get(dk);
      if (de) {
        de.completed++;
        de.total++;
      }
    }
  }

  // 8. Bit Health & Cross-Bit Network
  const nowMs = Date.now();
  const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
  const taskByIdMap = new Map(allTasks.map((t) => [t.id, t]));

  const bitHealth = assocBits.map((b) => {
    const bt = allTasks.filter((t) => t.bitId === b.id);
    const bDone = bt.filter((t) => t.status === "completed").length;
    const bCancel = bt.filter((t) => t.status === "cancelled").length;
    const bOpen = bt.filter(
      (t) =>
        t.status === "in_progress" ||
        t.status === "pause_requested" ||
        t.status === "blocked"
    );
    const bOverdue = bOpen.filter((t) => t.relativeDeadline.isOverdue).length;
    const bBlocked = bt.filter((t) => t.status === "blocked").length;
    const bUnassigned = bOpen.filter((t) => !t.assigneeId).length;
    const bUpcoming7Days = bOpen.filter((t) => {
      if (!t.deadline) return false;
      const ms = new Date(t.deadline).getTime();
      return ms >= nowMs && ms <= nowMs + sevenDaysMs;
    }).length;
    const denom = bt.length - bCancel;
    return {
      bitId: b.id,
      name: b.name,
      slug: b.slug,
      color: b.color,
      total: bt.length,
      open: bOpen.length,
      completed: bDone,
      overdue: bOverdue,
      blocked: bBlocked,
      unassigned: bUnassigned,
      upcoming7Days: bUpcoming7Days,
      progress: denom <= 0 ? 0 : Math.round((bDone / denom) * 100),
    };
  });

  // Cross-bit dependency & shared-project edges
  const edgeAcc = new Map<
    string,
    {
      fromBitId: string;
      toBitId: string;
      depCount: number;
      blockedCount: number;
      sharedProjectCount: number;
      sampleTitles: string[];
    }
  >();

  const ensureEdge = (fromBitId: string, toBitId: string) => {
    const key = `${fromBitId}::${toBitId}`;
    let entry = edgeAcc.get(key);
    if (!entry) {
      entry = {
        fromBitId,
        toBitId,
        depCount: 0,
        blockedCount: 0,
        sharedProjectCount: 0,
        sampleTitles: [],
      };
      edgeAcc.set(key, entry);
    }
    return entry;
  };

  for (const t of allTasks) {
    if (t.status === "completed" || t.status === "cancelled") continue;
    const prereqIds = new Set<string>(t.dependsOnTaskIds);
    if (t.blockedByTaskId) prereqIds.add(t.blockedByTaskId);

    for (const pid of prereqIds) {
      const prereq = taskByIdMap.get(pid);
      if (!prereq || prereq.bitId === t.bitId) continue;
      const edge = ensureEdge(t.bitId, prereq.bitId);
      edge.depCount += 1;
      if (t.status === "blocked") edge.blockedCount += 1;
      if (edge.sampleTitles.length < 3 && !edge.sampleTitles.includes(t.title)) {
        edge.sampleTitles.push(t.title);
      }
    }
  }

  // Also capture shared multi-bit projects (tags) so cross-bit collaboration is visible
  const tagBitIds = new Map<string, Set<string>>();
  for (const t of allTasks) {
    if (t.status === "cancelled") continue;
    for (const tg of t.tags) {
      if (!tagBitIds.has(tg.id)) tagBitIds.set(tg.id, new Set());
      tagBitIds.get(tg.id)!.add(t.bitId);
    }
  }
  for (const [, bitSet] of tagBitIds) {
    const arr = Array.from(bitSet);
    if (arr.length < 2) continue;
    for (let i = 0; i < arr.length; i++) {
      for (let j = i + 1; j < arr.length; j++) {
        const edge = ensureEdge(arr[i], arr[j]);
        edge.sharedProjectCount += 1;
      }
    }
  }

  const bitNameMap = new Map(assocBits.map((b) => [b.id, b.name]));
  const bitNetwork = {
    nodes: bitHealth.map((bh) => ({
      id: bh.bitId,
      name: bh.name,
      slug: bh.slug,
      color: bh.color,
      open: bh.open,
      overdue: bh.overdue,
      blocked: bh.blocked,
      unassigned: bh.unassigned,
      upcoming7Days: bh.upcoming7Days,
      progress: bh.progress,
    })),
    edges: Array.from(edgeAcc.values()).map((e) => ({
      ...e,
      fromBitName: bitNameMap.get(e.fromBitId) ?? "بیت",
      toBitName: bitNameMap.get(e.toBitId) ?? "بیت",
    })),
  };

  // 9. Manager-only Workload (strictly gated)
  let workload: {
    scope: "association" | "bits";
    rows: ReturnType<typeof computeAuthorizedWorkload> extends infer R
      ? R extends { forbidden: false; rows: infer Rows }
        ? Rows
        : never
      : never;
  } | null = null;

  if (ctx.permissions.canViewAnyWorkload) {
    const [members, assocBitMemberships, termTasks] = await Promise.all([
      db
        .select({
          id: users.id,
          fullName: users.fullName,
          avatarColor: users.avatarColor,
        })
        .from(associationMemberships)
        .innerJoin(users, eq(users.id, associationMemberships.userId))
        .where(eq(associationMemberships.associationId, ctx.association.id)),
      db
        .select({
          userId: bitMemberships.userId,
          bitId: bitMemberships.bitId,
          role: bitMemberships.role,
        })
        .from(bitMemberships)
        .innerJoin(bits, eq(bits.id, bitMemberships.bitId))
        .where(eq(bits.associationId, ctx.association.id)),
      ctx.activeTerm
        ? db
            .select({
              id: tasks.id,
              bitId: tasks.bitId,
              assigneeId: tasks.assigneeId,
              status: tasks.status,
              deadline: tasks.deadline,
              deletedAt: tasks.deletedAt,
            })
            .from(tasks)
            .where(
              and(
                eq(tasks.associationId, ctx.association.id),
                eq(tasks.termId, ctx.activeTerm.id),
                isNull(tasks.deletedAt)
              )
            )
        : Promise.resolve([]),
    ]);

    const wl = computeAuthorizedWorkload({
      permissions: ctx.permissions,
      members,
      bitMemberships: assocBitMemberships,
      tasks: termTasks,
    });
    if (!wl.forbidden) {
      workload = { scope: wl.scope, rows: wl.rows };
    }
  }

  return jsonOk({
    roleView,
    generatedAt: new Date().toISOString(),
    kpis,
    powerBi,
    velocity,
    bottlenecks,
    events,
    heatmap: Array.from(heatmapMap.values()),
    bitHealth,
    bitNetwork,
    workload,
  });
}
