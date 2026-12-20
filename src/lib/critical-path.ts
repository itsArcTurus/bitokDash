import type { TaskPriority, TaskStatus } from "./constants";
import { toPersianDigits } from "./jalali";

export interface CriticalPathTaskInput {
  id: string;
  title: string;
  bitId: string;
  bitName: string;
  bitColor: string;
  status: TaskStatus;
  priority: TaskPriority;
  assigneeName: string | null;
  durationDays?: number | null;
  deadline: string | null;
  createdAt: string;
  isOverdue: boolean;
  blockReason?: string | null;
  pauseReason?: string | null;
  blockedByTaskId?: string | null;
}

export interface CriticalPathEdgeInput {
  fromTaskId: string; // prerequisite task
  toTaskId: string; // dependent task
}

export interface CriticalPathNode extends CriticalPathTaskInput {
  stage: number;
  laneId: string;
  durationDays: number;
  earliestStart: number;
  earliestFinish: number;
  latestStart: number;
  latestFinish: number;
  slack: number;
  isCritical: boolean;
  riskLevel: "ok" | "warning" | "critical";
  prerequisites: string[];
  dependents: string[];
}

export interface CriticalPathEdge {
  id: string;
  from: string;
  to: string;
  isCritical: boolean;
  isBrokenBlocker: boolean;
}

export type EventHealthStatus = "healthy" | "at_risk" | "critical";

export interface EventCriticalPathResult {
  event: {
    id: string;
    name: string;
    color: string;
    description: string;
    targetDate: string | null;
  };
  lanes: Array<{ id: string; label: string; color: string }>;
  nodes: CriticalPathNode[];
  edges: CriticalPathEdge[];
  criticalPathIds: string[];
  totalCriticalDays: number;
  hasCycle: boolean;
  progress: number;
  healthScore: number;
  healthStatus: EventHealthStatus;
  healthLabel: "سالم" | "نیازمند توجه" | "بحرانی";
  healthReasons: string[];
  stats: {
    total: number;
    completed: number;
    open: number;
    blocked: number;
    overdue: number;
    criticalTotal: number;
    criticalCompleted: number;
    criticalBlocked: number;
    criticalOverdue: number;
  };
  nextCriticalTask: {
    id: string;
    title: string;
    status: TaskStatus;
    bitName: string;
    isOverdue: boolean;
  } | null;
}

const PRIORITY_DURATION: Record<TaskPriority, number> = {
  high: 4,
  normal: 3,
  low: 2,
};

function computeTaskDuration(task: CriticalPathTaskInput): number {
  if (task.durationDays !== undefined) return task.durationDays ?? 0;
  if (task.status === "completed") return 1;
  let weight = PRIORITY_DURATION[task.priority] ?? 3;
  if (task.status === "blocked") weight += 3;
  else if (task.status === "pause_requested") weight += 2;
  if (task.isOverdue) weight += 2;
  return weight;
}

function getRiskLevel(task: CriticalPathTaskInput): "ok" | "warning" | "critical" {
  if (task.status === "completed") return "ok";
  if (task.status === "blocked" || task.isOverdue) return "critical";
  if (task.status === "pause_requested") return "warning";
  return "ok";
}

/**
 * Checks if adding edge `fromTaskId -> toTaskId` (fromTaskId is prerequisite for toTaskId)
 * would introduce a directed cycle.
 */
export function wouldCreateCycle(
  edges: CriticalPathEdgeInput[],
  fromTaskId: string,
  toTaskId: string
): boolean {
  if (!fromTaskId || !toTaskId) return false;
  if (fromTaskId === toTaskId) return true;

  // Adding fromTaskId -> toTaskId creates a cycle iff fromTaskId is reachable from toTaskId.
  const adj = new Map<string, string[]>();
  for (const e of edges) {
    if (e.fromTaskId === e.toTaskId) continue;
    const list = adj.get(e.fromTaskId) ?? [];
    list.push(e.toTaskId);
    adj.set(e.fromTaskId, list);
  }

  const visited = new Set<string>();
  const stack = [toTaskId];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (cur === fromTaskId) return true;
    if (visited.has(cur)) continue;
    visited.add(cur);
    const nexts = adj.get(cur) ?? [];
    for (const nxt of nexts) {
      if (!visited.has(nxt)) stack.push(nxt);
    }
  }
  return false;
}

export function computeEventCriticalPath(input: {
  event: {
    id: string;
    name: string;
    color: string;
    description: string;
    targetDate: string | null;
  };
  tasks: CriticalPathTaskInput[];
  edges: CriticalPathEdgeInput[];
  now?: Date;
}): EventCriticalPathResult {
  const now = input.now ?? new Date();
  const activeTasks = input.tasks.filter((t) => t.status !== "cancelled");
  const taskMap = new Map(activeTasks.map((t) => [t.id, t]));

  // Build unique lanes ordered by first task appearance
  const laneMap = new Map<string, { id: string; label: string; color: string }>();
  for (const t of activeTasks) {
    if (!laneMap.has(t.bitId)) {
      laneMap.set(t.bitId, { id: t.bitId, label: t.bitName, color: t.bitColor });
    }
  }

  // Deduplicate edges restricted to tasks inside this event
  const edgePairSet = new Set<string>();
  const rawEdges: CriticalPathEdgeInput[] = [];

  const pushEdge = (fromTaskId: string, toTaskId: string) => {
    if (fromTaskId === toTaskId) return;
    if (!taskMap.has(fromTaskId) || !taskMap.has(toTaskId)) return;
    const key = `${fromTaskId}=>${toTaskId}`;
    if (edgePairSet.has(key)) return;
    edgePairSet.add(key);
    rawEdges.push({ fromTaskId, toTaskId });
  };

  for (const e of input.edges) {
    pushEdge(e.fromTaskId, e.toTaskId);
  }
  for (const t of activeTasks) {
    if (t.blockedByTaskId) {
      pushEdge(t.blockedByTaskId, t.id);
    }
  }

  // Break any cycle safely while running topological sort
  const safeEdges: CriticalPathEdgeInput[] = [];
  let hasCycle = false;
  for (const e of rawEdges) {
    if (wouldCreateCycle(safeEdges, e.fromTaskId, e.toTaskId)) {
      hasCycle = true;
      continue;
    }
    safeEdges.push(e);
  }

  const prereqMap = new Map<string, string[]>();
  const dependentMap = new Map<string, string[]>();
  const inDegree = new Map<string, number>();

  for (const t of activeTasks) {
    prereqMap.set(t.id, []);
    dependentMap.set(t.id, []);
    inDegree.set(t.id, 0);
  }

  for (const e of safeEdges) {
    dependentMap.get(e.fromTaskId)!.push(e.toTaskId);
    prereqMap.get(e.toTaskId)!.push(e.fromTaskId);
    inDegree.set(e.toTaskId, (inDegree.get(e.toTaskId) ?? 0) + 1);
  }

  // Kahn topological sort (deterministic tie-breaker by createdAt then id)
  const queue = activeTasks
    .filter((t) => (inDegree.get(t.id) ?? 0) === 0)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
    .map((t) => t.id);

  const topoOrder: string[] = [];
  while (queue.length > 0) {
    const id = queue.shift()!;
    topoOrder.push(id);
    for (const depId of dependentMap.get(id) ?? []) {
      const nextDeg = (inDegree.get(depId) ?? 1) - 1;
      inDegree.set(depId, nextDeg);
      if (nextDeg === 0) {
        queue.push(depId);
      }
    }
  }

  // Duration and Forward Pass (ES, EF, stage)
  const durationMap = new Map<string, number>();
  const esMap = new Map<string, number>();
  const efMap = new Map<string, number>();
  const stageMap = new Map<string, number>();

  for (const id of topoOrder) {
    const task = taskMap.get(id)!;
    const dur = computeTaskDuration(task);
    durationMap.set(id, dur);

    const preds = prereqMap.get(id) ?? [];
    let es = 0;
    let stage = 0;
    for (const p of preds) {
      const pEf = efMap.get(p) ?? 0;
      const pStage = stageMap.get(p) ?? 0;
      if (pEf > es) es = pEf;
      if (pStage + 1 > stage) stage = pStage + 1;
    }
    esMap.set(id, es);
    efMap.set(id, es + dur);
    stageMap.set(id, stage);
  }

  let projectDuration = 0;
  for (const ef of efMap.values()) {
    if (ef > projectDuration) projectDuration = ef;
  }

  // Backward Pass (LS, LF, slack)
  const lsMap = new Map<string, number>();
  const lfMap = new Map<string, number>();
  const slackMap = new Map<string, number>();

  for (let i = topoOrder.length - 1; i >= 0; i--) {
    const id = topoOrder[i];
    const dur = durationMap.get(id) ?? 1;
    const succs = dependentMap.get(id) ?? [];
    let lf = projectDuration;
    if (succs.length > 0) {
      lf = Math.min(...succs.map((s) => lsMap.get(s) ?? projectDuration));
    }
    const ls = lf - dur;
    lfMap.set(id, lf);
    lsMap.set(id, ls);
    slackMap.set(id, Math.max(0, ls - (esMap.get(id) ?? 0)));
  }

  // Extract single primary Critical Path chain from a terminal zero-slack node back to root
  const criticalPathIds: string[] = [];
  const ready = !activeTasks.some(t => t.durationDays !== undefined) ||
    (!hasCycle && safeEdges.length > 0 && activeTasks.every(t => t.durationDays && t.durationDays > 0 &&
      t.deadline && Number.isFinite(Date.parse(t.deadline))));
  if (ready && topoOrder.length > 0) {
    const terminalCandidates = topoOrder.filter(
      (id) => (efMap.get(id) ?? 0) === projectDuration && (slackMap.get(id) ?? 0) === 0
    );
    const scoreTieBreaker = (id: string): number => {
      const t = taskMap.get(id)!;
      let score = 0;
      if (t.status === "blocked") score += 40;
      if (t.isOverdue) score += 25;
      if (t.status !== "completed") score += 15;
      if (t.priority === "high") score += 10;
      return score;
    };

    let current: string | undefined = terminalCandidates.sort(
      (a, b) => scoreTieBreaker(b) - scoreTieBreaker(a)
    )[0];

    const guard = new Set<string>();
    while (current && !guard.has(current)) {
      const curId: string = current;
      guard.add(curId);
      criticalPathIds.unshift(curId);
      const preds: string[] = (prereqMap.get(curId) ?? []).filter(
        (p) =>
          (slackMap.get(p) ?? 1) === 0 &&
          (efMap.get(p) ?? 0) === (esMap.get(curId) ?? 0)
      );
      if (preds.length === 0) break;
      preds.sort((a, b) => scoreTieBreaker(b) - scoreTieBreaker(a));
      current = preds[0];
    }
  }

  const criticalSet = new Set(criticalPathIds);

  const nodes: CriticalPathNode[] = topoOrder.map((id) => {
    const t = taskMap.get(id)!;
    const slack = slackMap.get(id) ?? 0;
    return {
      ...t,
      stage: stageMap.get(id) ?? 0,
      laneId: t.bitId,
      durationDays: durationMap.get(id) ?? 1,
      earliestStart: esMap.get(id) ?? 0,
      earliestFinish: efMap.get(id) ?? 1,
      latestStart: lsMap.get(id) ?? 0,
      latestFinish: lfMap.get(id) ?? 1,
      slack,
      isCritical: criticalSet.has(id),
      riskLevel: getRiskLevel(t),
      prerequisites: prereqMap.get(id) ?? [],
      dependents: dependentMap.get(id) ?? [],
    };
  });

  const criticalEdgePairs = new Set<string>();
  for (let i = 0; i < criticalPathIds.length - 1; i++) {
    criticalEdgePairs.add(`${criticalPathIds[i]}=>${criticalPathIds[i + 1]}`);
  }

  const edges: CriticalPathEdge[] = safeEdges.map((e) => {
    const fromTask = taskMap.get(e.fromTaskId);
    const toTask = taskMap.get(e.toTaskId);
    const isBrokenBlocker = Boolean(
      toTask &&
        toTask.status === "blocked" &&
        fromTask &&
        fromTask.status !== "completed"
    );
    return {
      id: `${e.fromTaskId}__${e.toTaskId}`,
      from: e.fromTaskId,
      to: e.toTaskId,
      isCritical: criticalEdgePairs.has(`${e.fromTaskId}=>${e.toTaskId}`),
      isBrokenBlocker,
    };
  });

  const completed = activeTasks.filter((t) => t.status === "completed").length;
  const blocked = activeTasks.filter((t) => t.status === "blocked").length;
  const open = activeTasks.filter((t) => t.status !== "completed").length;
  const overdue = activeTasks.filter(
    (t) => t.status !== "completed" && t.isOverdue
  ).length;
  const progress =
    activeTasks.length === 0 ? 0 : Math.round((completed / activeTasks.length) * 100);

  const criticalNodes = nodes.filter((n) => n.isCritical);
  const criticalCompleted = criticalNodes.filter(
    (n) => n.status === "completed"
  ).length;
  const criticalBlocked = criticalNodes.filter(
    (n) => n.status === "blocked"
  ).length;
  const criticalOverdue = criticalNodes.filter(
    (n) => n.status !== "completed" && n.isOverdue
  ).length;
  const criticalPaused = criticalNodes.filter(
    (n) => n.status === "pause_requested"
  ).length;

  // Health Score driven by Critical Path
  let healthScore = 100;
  const healthReasons: string[] = [];

  if (activeTasks.length === 0) {
    healthReasons.push("هنوز تسکی برای این رویداد ثبت نشده است.");
  } else {
    if (criticalBlocked > 0) {
      healthScore -= criticalBlocked * 24;
      healthReasons.push(
        `${toPersianDigits(criticalBlocked)} تسک روی مسیر بحرانی متوقف شده است.`
      );
    }
    if (criticalOverdue > 0) {
      healthScore -= criticalOverdue * 18;
      healthReasons.push(
        `${toPersianDigits(criticalOverdue)} تسک مسیر بحرانی از ددلاین عقب افتاده است.`
      );
    }
    if (criticalPaused > 0) {
      healthScore -= criticalPaused * 12;
      healthReasons.push(
        `${toPersianDigits(criticalPaused)} تسک مسیر بحرانی در انتظار تایید وقفه است.`
      );
    }

    const offCritBlocked = blocked - criticalBlocked;
    const offCritOverdue = overdue - criticalOverdue;
    if (offCritBlocked > 0) {
      healthScore -= offCritBlocked * 8;
      healthReasons.push(
        `${toPersianDigits(offCritBlocked)} تسک فرعی (خارج از مسیر بحرانی) متوقف است.`
      );
    }
    if (offCritOverdue > 0) {
      healthScore -= offCritOverdue * 6;
      healthReasons.push(
        `${toPersianDigits(offCritOverdue)} تسک فرعی دارای تأخیر ددلاین است.`
      );
    }

    if (input.event.targetDate && open > 0) {
      const target = new Date(input.event.targetDate);
      const diffDays = Math.round(
        (target.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)
      );
      if (!Number.isNaN(diffDays) && diffDays <= 3 && criticalCompleted < criticalNodes.length) {
        healthScore -= 15;
        healthReasons.push(
          diffDays < 0
            ? "تاریخ هدف رویداد گذشته اما مسیر بحرانی هنوز تکمیل نشده است."
            : "کمتر از ۳ روز تا تاریخ هدف باقی مانده و گلوگاه بحرانی باز وجود دارد."
        );
      }
    }

    if (healthReasons.length === 0) {
      healthReasons.push(
        criticalNodes.length > 0 && criticalCompleted === criticalNodes.length
          ? "تمام گره‌های مسیر بحرانی با موفقیت تکمیل شده‌اند."
          : "مسیر بحرانی رویداد بدون توقف یا تأخیر بحرانی در جریان است."
      );
    }
  }

  healthScore = Math.max(8, Math.min(100, Math.round(healthScore)));
  const healthStatus: EventHealthStatus =
    healthScore >= 75 ? "healthy" : healthScore >= 45 ? "at_risk" : "critical";
  const healthLabel =
    healthStatus === "healthy"
      ? "سالم"
      : healthStatus === "at_risk"
        ? "نیازمند توجه"
        : "بحرانی";

  const nextCrit =
    criticalNodes.find((n) => n.status !== "completed") ?? null;

  return {
    event: input.event,
    lanes: Array.from(laneMap.values()),
    nodes,
    edges,
    criticalPathIds,
    totalCriticalDays: ready ? projectDuration : 0,
    hasCycle,
    progress,
    healthScore,
    healthStatus,
    healthLabel,
    healthReasons,
    stats: {
      total: activeTasks.length,
      completed,
      open,
      blocked,
      overdue,
      criticalTotal: criticalNodes.length,
      criticalCompleted,
      criticalBlocked,
      criticalOverdue,
    },
    nextCriticalTask: nextCrit
      ? {
          id: nextCrit.id,
          title: nextCrit.title,
          status: nextCrit.status,
          bitName: nextCrit.bitName,
          isOverdue: nextCrit.isOverdue,
        }
      : null,
  };
}

/**
 * Generates a schema-valid Archify v1 Workflow JSON representation of the Event Critical Path.
 */
export function buildArchifyWorkflowJson(result: EventCriticalPathResult) {
  const maxStage = result.nodes.reduce((m, n) => Math.max(m, n.stage), 0);

  const lanes = result.lanes.map((l) => ({
    id: l.id,
    label: l.label,
  }));

  const phases =
    maxStage > 0
      ? [
          {
            id: "critical-chain",
            label: "زنجیره اجرای رویداد",
            fromCol: 0,
            toCol: maxStage,
            variant: "emphasis",
          },
        ]
      : [];

  const nodes = result.nodes.map((n) => ({
    id: n.id,
    lane: n.laneId,
    col: n.stage,
    type:
      n.status === "blocked"
        ? "security"
        : n.status === "completed"
          ? "backend"
          : n.isCritical
            ? "cloud"
            : "frontend",
    label: n.title.slice(0, 48),
    sublabel: `${n.bitName} · ${n.assigneeName ?? "بدون مسئول"}`,
    tag: n.isCritical ? "مسیر بحرانی" : `شناوری ${n.slack}`,
  }));

  const edges = result.edges.map((e) => ({
    from: e.from,
    to: e.to,
    ...(e.isCritical
      ? { variant: "emphasis", label: "بحرانی" }
      : { variant: "dashed" }),
    ...(e.isBrokenBlocker ? { role: "error" } : {}),
  }));

  return {
    schema_version: 1,
    diagram_type: "workflow",
    meta: {
      title: `مسیر بحرانی: ${result.event.name}`,
      output: `event-${result.event.id}-critical-path.html`,
      animation: "trace",
      quality_profile: "showcase",
    },
    lanes,
    phases,
    mainPath: result.criticalPathIds,
    nodes,
    edges,
    cards: [
      {
        dot:
          result.healthStatus === "healthy"
            ? "emerald"
            : result.healthStatus === "at_risk"
              ? "amber"
              : "rose",
        title: `وضعیت سلامت: ${result.healthLabel} (${toPersianDigits(result.healthScore)}٪)`,
        items: result.healthReasons,
      },
      {
        dot: "cyan",
        title: "شاخص‌های مسیر بحرانی",
        items: [
          `تعداد گره‌های مسیر بحرانی: ${toPersianDigits(result.stats.criticalTotal)}`,
          `تکمیل‌شده روی مسیر بحرانی: ${toPersianDigits(result.stats.criticalCompleted)}`,
          `پیشرفت کل رویداد: ${toPersianDigits(result.progress)}٪`,
        ],
      },
    ],
  };
}
