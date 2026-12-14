import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import {
  aiSettings,
  associationMemberships,
  bitMemberships,
  bits,
  tasks,
  users,
} from "@/db/schema";
import { getAuthedContextWithPerms, jsonErr, jsonOk } from "@/lib/api-helpers";
import { TASK_STATUS_META, type TaskStatus } from "@/lib/constants";
import { formatJalali, toLocalDateKey, toPersianDigits } from "@/lib/jalali";
import { getHydratedTasks, type HydratedTask } from "@/lib/task-queries";
import { computeAuthorizedWorkload } from "@/lib/workload-analytics";

export interface DrillNode {
  key: string;
  label: string;
  count: number;
  secondaryCount?: number;
  secondaryLabel?: string;
  color: string;
  targetHref: string;
}

export interface DrillLeafTask {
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

export interface PowerBiTree {
  rootTitle: string;
  level0: DrillNode[];
  level1ByKey: Record<string, { title: string; targetHref: string; nodes: DrillNode[] }>;
  level2ByCompositeKey: Record<
    string,
    { title: string; subtitle: string; targetHref: string; tasks: DrillLeafTask[] }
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
    reason: t.blockReason || t.blockedByTaskTitle || t.pauseReason || t.cancelReason,
  };
}

function buildStatusBreakdown(
  subset: HydratedTask[],
  bitIdParam: string | null,
  mineOnly = false
): {
  nodes: DrillNode[];
  leavesByStatus: Record<string, { title: string; subtitle: string; targetHref: string; tasks: DrillLeafTask[] }>;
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
    { title: string; subtitle: string; targetHref: string; tasks: DrillLeafTask[] }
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

  const allTasks = await getHydratedTasks({
    associationId: ctx.association.id,
    termId: ctx.activeTerm?.id,
  });

  const assocBits = await db
    .select()
    .from(bits)
    .where(eq(bits.associationId, ctx.association.id));

  // Scope tasks per role
  const coordBitSet = new Set(ctx.permissions.coordinatedBitIds);
  const scopedTasks =
    roleView === "coordinator"
      ? allTasks.filter((t) => coordBitSet.has(t.bitId))
      : roleView === "bit_member"
        ? allTasks.filter((t) => t.assigneeId === ctx.user.id)
        : allTasks;

  const scopedBits =
    roleView === "coordinator"
      ? assocBits.filter((b) => coordBitSet.has(b.id))
      : assocBits;

  // Build Power BI 2-Level Drill-Down Tree
  const level0: DrillNode[] = [];
  const level1ByKey: PowerBiTree["level1ByKey"] = {};
  const level2ByCompositeKey: PowerBiTree["level2ByCompositeKey"] = {};

  if (roleView === "coordinator") {
    // Coordinator Level 0: Statuses of their Bit(s) -> Level 1: Bit Tags or Assignees -> Level 2: Tasks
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
    // Secretary, Bit Member (own tasks by Bit), Mentor, Association Member:
    // Level 0: Bits -> Level 1: Statuses in that Bit -> Level 2: Granular Tasks + navigate to Bit/Tasks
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
        ? `دریل‌داون وضعیت ${scopedBits.map((b) => b.name).join(" و ")}`
        : roleView === "bit_member"
          ? "دریل‌داون تسک‌های من بر اساس بیت"
          : "دریل‌داون وضعیت بیت‌های انجمن",
    level0,
    level1ByKey,
    level2ByCompositeKey,
  };

  // Velocity (6 weeks on scoped tasks)
  const now = new Date();
  const completedScoped = scopedTasks.filter((t) => t.status === "completed");
  const velocity = [];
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

  // Personal or Association Heatmap (84 days)
  const heatmapSource = roleView === "bit_member" ? scopedTasks : allTasks;
  const heatmapMap = new Map<
    string,
    { dateKey: string; jalaliLabel: string; created: number; completed: number; total: number }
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

  // Personal Path Health (for Bit Member)
  const myOpen = scopedTasks.filter(
    (t) =>
      t.status === "in_progress" ||
      t.status === "pause_requested" ||
      t.status === "blocked"
  );
  const myOverdue = myOpen.filter((t) => t.relativeDeadline.isOverdue).length;
  const myDone = completedScoped.length;
  const myTotalNonCancelled = scopedTasks.filter(
    (t) => t.status !== "cancelled"
  ).length;
  const completionPct =
    myTotalNonCancelled === 0
      ? 100
      : Math.round((myDone / myTotalNonCancelled) * 100);
  const pathHealthScore = Math.max(
    15,
    Math.min(100, Math.round(completionPct * 0.55 + (myOverdue === 0 ? 45 : Math.max(0, 45 - myOverdue * 15))))
  );

  // Manager-only Workload (strictly gated)
  let workload: { scope: "association" | "bits"; rows: ReturnType<typeof computeAuthorizedWorkload> extends infer R ? R extends { forbidden: false; rows: infer Rows } ? Rows : never : never } | null = null;
  if (ctx.permissions.canViewAnyWorkload) {
    const members = await db
      .select({
        id: users.id,
        fullName: users.fullName,
        avatarColor: users.avatarColor,
      })
      .from(associationMemberships)
      .innerJoin(users, eq(users.id, associationMemberships.userId))
      .where(eq(associationMemberships.associationId, ctx.association.id));

    const assocBitMemberships = await db
      .select({
        userId: bitMemberships.userId,
        bitId: bitMemberships.bitId,
        role: bitMemberships.role,
      })
      .from(bitMemberships)
      .innerJoin(bits, eq(bits.id, bitMemberships.bitId))
      .where(eq(bits.associationId, ctx.association.id));

    const termTasks = ctx.activeTerm
      ? await db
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
      : [];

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

  // Secretary-only AI connection status
  let aiConfigured = false;
  if (ctx.permissions.isSecretary) {
    const [aiRow] = await db
      .select({ apiKey: aiSettings.apiKey })
      .from(aiSettings)
      .where(eq(aiSettings.associationId, ctx.association.id));
    aiConfigured = Boolean(
      aiRow?.apiKey ||
        process.env.GEMINI_API_KEY?.trim() ||
        process.env.AI_API_KEY?.trim()
    );
  }

  // Column 1 ("Today / Focus") list tailored by role
  const todayTasks =
    roleView === "bit_member"
      ? [
          ...myOpen.filter((t) => t.blockingCleared),
          ...myOpen.filter((t) => t.relativeDeadline.isOverdue),
          ...myOpen.filter(
            (t) => !t.blockingCleared && !t.relativeDeadline.isOverdue
          ),
        ].slice(0, 7)
      : [
          ...scopedTasks.filter((t) => t.status === "pause_requested"),
          ...scopedTasks.filter((t) => t.blockingCleared),
          ...scopedTasks.filter(
            (t) =>
              t.relativeDeadline.isOverdue &&
              t.status !== "pause_requested"
          ),
          ...scopedTasks.filter(
            (t) =>
              t.status === "in_progress" && !t.relativeDeadline.isOverdue
          ),
        ]
          .filter((t, i, arr) => arr.findIndex((x) => x.id === t.id) === i)
          .slice(0, 7);

  // Bit summary list
  const bitSummaries = scopedBits.map((b) => {
    const bt = allTasks.filter((t) => t.bitId === b.id);
    const done = bt.filter((t) => t.status === "completed").length;
    const canc = bt.filter((t) => t.status === "cancelled").length;
    const open = bt.filter(
      (t) =>
        t.status === "in_progress" ||
        t.status === "pause_requested" ||
        t.status === "blocked"
    );
    const overdue = open.filter((t) => t.relativeDeadline.isOverdue).length;
    const denom = bt.length - canc;
    return {
      id: b.id,
      name: b.name,
      slug: b.slug,
      color: b.color,
      open: open.length,
      overdue,
      progress: denom <= 0 ? 0 : Math.round((done / denom) * 100),
    };
  });

  return jsonOk({
    roleView,
    summary: {
      open: myOpen.length,
      overdue: myOverdue,
      completed: completedScoped.length,
      blockedOrPaused: scopedTasks.filter(
        (t) => t.status === "blocked" || t.status === "pause_requested"
      ).length,
      pathHealthScore,
    },
    todayTasks,
    powerBi,
    velocity,
    heatmap: Array.from(heatmapMap.values()),
    workload,
    bitSummaries,
    aiConfigured,
  });
}
