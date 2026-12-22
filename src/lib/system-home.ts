import { expandBitWork } from "./bit-work-progress";
import { listStandaloneTasksForUser } from "./standalone-tasks";
import { eventPlan } from "./event-plan";
import { eq } from "drizzle-orm";
import { systemDb } from "@/db/system-db";
import { collaborations, prerequisites, systemTerms, taskRequests } from "@/db/system-schema";
import { activeTaskMentors, getVisibleCirclesForUser } from "./system-permissions";
import { replacementMembers, listTasksForUser } from "./system-tasks";
import { listMeetingsForUser } from "./system-meetings";
import { normalizeTaskForUi } from "./task-normalize";
import { formatRelativeJalali } from "./jalali";

const palette: Record<string, string> = {
  bitmedia: "#EC4899", bitchallenge: "#254EDB", bitlearn: "#0D9488",
  bitroad: "#D97706", bitalk: "#7C3AED", zerobit: "#475569",
};
const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tehran" });
function tehranDate(value: string | Date) {
  if (typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value)) return value;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? day.format(date) : "";
}

type Task = Awaited<ReturnType<typeof listTasksForUser>>[number];

export function progressOf(rows: Pick<Task, "status">[]) {
  const total = rows.filter(t => t.status !== "cancelled").length;
  const completed = rows.filter(t => t.status === "completed").length;
  return { total, completed, progress: total ? Math.round(100 * completed / total) : 0 };
}

export async function getHome(actor: string, term: typeof systemTerms.$inferSelect | null) {
  const [entries, rows, meetings, requests, partners, edges, mentors, standalone] = await Promise.all([
    getVisibleCirclesForUser(actor), listTasksForUser(actor), listMeetingsForUser(actor),
    systemDb.select({ id: taskRequests.id, reason: taskRequests.reason, createdAt: taskRequests.createdAt, taskId: taskRequests.taskId,
      requester: taskRequests.requesterId, kind: taskRequests.kind })
      .from(taskRequests).where(eq(taskRequests.status, "pending")),
    systemDb.select({ eventId: collaborations.eventId, bitId: collaborations.providingBitId })
      .from(collaborations),
    systemDb.select().from(prerequisites), activeTaskMentors(),
    listStandaloneTasksForUser(actor, { termId: term?.id }),
  ]);
  const today = tehranDate(new Date());
  const bits = entries.filter(e => e.circle.kind === "bit");
  const bitMap = new Map(bits.map(({ circle: b }) => [b.id, {
    id: b.id, label: b.title, slug: b.slug ?? b.id, color: palette[b.slug?.toLowerCase() ?? ""] ?? "#254EDB",
  }]));
  const events = entries.filter(({ circle: c, permissions }) =>
    permissions.canView && (c.kind === "event" || c.kind === "workgroup") &&
    c.status !== "archived" && c.termId === (term?.id ?? null));
  const byId = new Map(events.map(e => [e.circle.id, e]));
  const root = entries.find(e => e.circle.kind === "association");
  const secretary = root?.isDirectOwner ?? false;
  const head = bits.some(e => e.isDirectOwner);
  const coordinator = events.some(e => e.isDirectOwner && e.circle.kind === "event");
  const mentored = events.filter(e => (e.isMember && e.mentoredRoleIds.length) || (e.isDirectOwner && e.circle.kind === "workgroup"));
  const roleView = secretary ? "secretary" : head ? "head" : coordinator ? "coordinator" :
    mentored.length ? "mentor" : bits.some(e => e.isMember) || events.length ? "bit_member" : "association_member";

  // listTasksForUser applies the same task-level permissions as /api/tasks.
  const scoped = rows.filter(t => byId.has(t.eventId));
  const taskMap = new Map(scoped.map(t => [t.id, t]));
  const mentorByRole = new Map(mentors.map(m => [m.roleId, m]));
  const pending = new Map<string, {
    id: string; kind: "pause" | "withdrawal"; reason: string; createdAt: string;
    canReview: boolean; candidates: Awaited<ReturnType<typeof replacementMembers>>;
  }>();
  for (const r of requests) {
    const task = taskMap.get(r.taskId);
    if (!task || task.assigneeId !== r.requester || !["in_progress", "paused"].includes(task.status)) continue;
    const event = byId.get(task.eventId)!;
    const mentor = task.roleId ? mentorByRole.get(task.roleId) : undefined;
    const reviewer = mentor?.circleId === task.eventId ? mentor.userId : event.circle.ownerId;
    const canReview = reviewer === actor && actor !== r.requester;
    if (!canReview && actor !== r.requester && !event.permissions.canManageCircle) continue;
    pending.set(task.id, {
      id: r.id, kind: r.kind, createdAt: r.createdAt, canReview,
      reason: canReview || actor === r.requester ? r.reason : "",
      candidates: canReview ? await replacementMembers(task) : [],
    });
  }
  const open = scoped.filter(t => t.status !== "cancelled" && t.status !== "completed" &&
    byId.get(t.eventId)?.circle.status === "active")
    .sort((a,b) => (a.dueAt ? Date.parse(a.dueAt) : Infinity) - (b.dueAt ? Date.parse(b.dueAt) : Infinity))
    .map(t => {
      const entry = byId.get(t.eventId)!;
      const bit = bitMap.get(entry.circle.parentId ?? "");
      const due = t.dueAt && tehranDate(t.dueAt);
      const relativeDeadline = formatRelativeJalali(due ? due + "T12:00:00" : null, new Date(today + "T12:00:00"));
      const request = pending.get(t.id);
      const reason = request ? (request.kind === "pause" ? "درخواست وقفه" : "درخواست انصراف") +
        (t.assigneeId === actor ? " در انتظار تصمیم" : " در انتظار بررسی") :
        t.status === "unassigned" ? "بدون مسئول" : t.status === "paused" ? "متوقف" :
        relativeDeadline.isOverdue ? "عقب‌افتاده" : "";
      const task = normalizeTaskForUi({ ...t, associationId: root?.circle.id, bitId: bit?.id, bitName: bit?.label, bitColor: bit?.color,
        relativeDeadline }, term?.id ?? "");
      return { ...task, request, blockingCleared: false, attentionReason: reason, isAssignedToMe: t.assigneeId === actor,
        mentored: (entry.isDirectOwner && entry.circle.kind === "workgroup") || !!(entry.isMember && t.roleId && entry.mentoredRoleIds.includes(t.roleId)) };
    });
  const mentorTasks = open.filter(t => t.mentored);
  const members = new Map<string, { userId: string; fullName: string; activeCount: number; overdueCount: number; blockedCount: number }>();
  for (const t of mentorTasks) {
    if (!t.assigneeId) continue;
    const m = members.get(t.assigneeId) ?? { userId: t.assigneeId, fullName: t.assigneeName ?? "—",
      activeCount: 0, overdueCount: 0, blockedCount: 0 };
    if (t.status === "blocked") m.blockedCount++;
    else m.activeCount++;
    if (t.relativeDeadline.isOverdue) m.overdueCount++;
    members.set(m.userId, m);
  }

  const myEvents = events.map(({ circle: c, permissions, isMember, mentoredRoleIds }) => {
    const bit = bitMap.get(c.parentId ?? "");
    const tasks = scoped.filter(t => t.eventId === c.id);
    const { total, completed, progress } = progressOf(tasks);
    const canAnalyze = permissions.canManageCircle || (isMember && mentoredRoleIds.length > 0);
    const jobs = tasks.filter(t => t.status !== "cancelled");
    const jobIds = new Set(jobs.map(t => t.id));
    const links = edges.filter(e => jobIds.has(e.taskId));
    const plan = canAnalyze && links.every(e => jobIds.has(e.requiresId))
      ? eventPlan(jobs, links) : null;
    const next = plan?.nodes.find(n => !n.slack && taskMap.get(n.id)?.status === "in_progress" &&
      links.every(e => e.taskId !== n.id || taskMap.get(e.requiresId)?.status === "completed"));
    const nextCriticalTask = next ? open.find(t => t.id === next.id) : undefined;
    const ids = new Set([c.parentId, ...partners.filter(p => p.eventId === c.id).map(p => p.bitId)]);
    return { id: c.id, name: c.title, color: bit?.color ?? "#254EDB", progress,
      nextCriticalTask, totalTasks: total, completedTasks: completed, canAnalyze, personal: !permissions.canManageCircle,
      participatingBits: [...ids].flatMap(id => {
        const b = bitMap.get(id ?? "");
        return b ? [b] : [];
      }) };
  });
  const managedBits = bits.filter(e => e.permissions.canManageCircle).map(({circle: b}) => {
    const tasks = [...scoped.filter(t => byId.get(t.eventId)?.circle.parentId === b.id),
      ...standalone.filter(t => t.bitId === b.id).flatMap(expandBitWork)];
    const { total, completed, progress } = progressOf(tasks);
    const active = open.filter(t => t.bitId === b.id);
    return { ...bitMap.get(b.id)!, name: b.title, progress, open: total - completed,
      overdue: active.filter(t => t.relativeDeadline.isOverdue).length,
      blocked: active.filter(t => t.status === "blocked").length };
  });
  const agenda = meetings.filter(m => {
    const date = tehranDate(m.startsAt);
    if (date < today || m.myStatus === "declined") return false;
    if (m.circleId && entries.some(e => e.circle.id === m.circleId && e.circle.termId)) return byId.has(m.circleId);
    return !term || (date >= tehranDate(term.startDate) && (!term.endDate || date <= tehranDate(term.endDate)));
  }).map(({id, title, location, startsAt, durationMinutes, myStatus}) =>
    ({id, title, location, startsAt, durationMinutes, myStatus}));

  const bitWorkTasks = standalone.flatMap(work => {
    const current = work.steps?.find(step => !step.completed);
    if (!current || current.assigneeId !== actor || work.status !== "in_progress") return [];
    const task = normalizeTaskForUi({ ...work, id: work.id + ":" + current.id,
      title: work.title + " · " + current.title, bitName: work.bitTitle,
      assigneeId: current.assigneeId, assigneeName: work.stepNames[current.assigneeId],
      bitColor: bitMap.get(work.bitId ?? "")?.color }, term?.id ?? "");
    return [{ ...task, workId: work.id, stepId: current.id, isAssignedToMe: true }];
  });
  return {
    roleView, upcomingTasks: [...open.filter(t => t.isAssignedToMe).map(t => ({ ...t, workId: null as string | null, stepId: null as string | null })), ...bitWorkTasks],
    attentionTasks: open.filter(t => t.attentionReason && (!t.mentored || t.request))
      .sort((a,b) => Number(!!b.request?.canReview) - Number(!!a.request?.canReview)),
    mentorPanel: mentored.length ? {
      subSectionNames: mentored.map(e => e.circle.title), totalActive: mentorTasks.filter(t => t.status === "in_progress").length,
      attentionTasks: mentorTasks.filter(t => t.attentionReason && !t.request),
      memberAwareness: [...members.values()],
    } : null,
    todayMeetings: agenda.filter(m => tehranDate(m.startsAt) === today),
    upcomingMeetings: agenda.filter(m => tehranDate(m.startsAt) > today).slice(0, 2),
    myEvents, managedBits, canCreate: secretary || head || coordinator || mentored.some(e => e.isDirectOwner),
  } as const;
}

export type HomeData = Awaited<ReturnType<typeof getHome>>;
