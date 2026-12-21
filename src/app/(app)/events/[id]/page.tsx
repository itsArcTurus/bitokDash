"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { motion } from "motion/react";
import {
  Activity,
  AlertTriangle,
  Archive,
  CheckCircle2,
  ChevronLeft,
  GitBranch,
  Handshake,
  ListChecks,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useApp } from "@/components/providers/app-context";
import { CriticalPathGraph } from "@/components/events/critical-path-graph";
import { KanbanBoard } from "@/components/tasks/kanban-board";
import { TaskTable, type V2TaskTableMeta } from "@/components/tasks/task-table";
import { TaskDetailDrawer } from "@/components/tasks/task-detail-drawer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { JalaliDatePicker } from "@/components/ui/jalali-date-picker";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import type { TaskStatus } from "@/lib/constants";
import {
  buildArchifyWorkflowJson,
  computeEventCriticalPath,
  type CriticalPathTaskInput,
} from "@/lib/critical-path";
import { formatRelativeJalali, toPersianDigits } from "@/lib/jalali";
import { normalizeTaskForUi } from "@/lib/task-normalize";
import type { HydratedTask } from "@/lib/task-queries";

type V2Status = "in_progress" | "unassigned" | "paused" | "completed" | "cancelled";

interface CircleSummary {
  id: string;
  parentId: string | null;
  kind: "association" | "bit" | "event" | "workgroup";
  title: string;
  description: string;
  slug: string | null;
  termId: string | null;
  ownerId: string;
  ownerName?: string;
  status: "active" | "completed" | "archived";
  permissions: { canView: boolean; canManageCircle: boolean };
}

interface RawEventTask {
  id: string;
  eventId: string;
  parentTaskId: string | null;
  roleId: string | null;
  roleTitle?: string | null;
  title: string;
  description: string;
  assigneeId: string | null;
  assigneeName: string | null;
  status: V2Status;
  durationDays: number | null;
  dueAt: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  subtasksTotal?: number;
  subtasksDone?: number;
}

interface CircleMemberRow {
  userId: string;
  fullName: string;
  leftAt: string | null;
}

interface CircleRoleRow {
  id: string;
  title: string;
  description: string;
  mentorId: string | null;
  mentorName?: string | null;
  members?: Array<{ userId: string; fullName: string }>;
}

interface CollaborationRow {
  id: string;
  eventId: string;
  requestingBitId: string;
  requestingBitTitle: string;
  providingBitId: string;
  providingBitTitle: string;
  mode: "outsourcing" | "mentorship";
  representativeId: string | null;
  representativeName: string | null;
  description: string;
}

interface PlanningEdge {
  taskId: string;
  requiresId: string;
}

const HEALTH_PILL_META = {
  healthy: {
    pillClass:
      "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70",
    ringStroke: "#059669",
    iconColor: "text-emerald-600 dark:text-emerald-400",
  },
  at_risk: {
    pillClass:
      "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70",
    ringStroke: "#d97706",
    iconColor: "text-amber-600 dark:text-amber-400",
  },
  critical: {
    pillClass:
      "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/70",
    ringStroke: "#e11d48",
    iconColor: "text-rose-600 dark:text-rose-400",
  },
} as const;

const V2_STATUS_META: Record<V2Status, { label: string; pillClass: string }> = {
  in_progress: {
    label: "در حال انجام",
    pillClass: "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300",
  },
  unassigned: {
    label: "بدون مسئول",
    pillClass: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300",
  },
  paused: {
    label: "متوقف",
    pillClass: "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300",
  },
  completed: {
    label: "تکمیل‌شده",
    pillClass: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300",
  },
  cancelled: {
    label: "لغوشده",
    pillClass: "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300",
  },
};

export default function EventDetailPage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const eventId = params?.id ?? "";
  const { me, selectedTermId, refreshMe } = useApp();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [notFoundError, setNotFoundError] = useState<string | null>(null);
  const [circles, setCircles] = useState<CircleSummary[]>([]);
  const [eventCircle, setEventCircle] = useState<CircleSummary | null>(null);
  const [rawTasks, setRawTasks] = useState<RawEventTask[]>([]);
  const [incomplete,setIncomplete] = useState(true);
  const [board,setBoard] = useState(false);
  const [edges, setEdges] = useState<PlanningEdge[]>([]);
  const [removedTasks, setRemovedTasks] = useState<RawEventTask[]>([]);
  const [members, setMembers] = useState<CircleMemberRow[]>([]);
  const [roles, setRoles] = useState<CircleRoleRow[]>([]);
  const [collaborations, setCollaborations] = useState<CollaborationRow[]>([]);
  const [pendingRequestTaskIds, setPendingRequestTaskIds] = useState<Set<string>>(new Set());

  const [focusedTaskId, setFocusedTaskId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([]);
  const [bulkRoleId, setBulkRoleId] = useState("");

  // Add Task Form
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDesc, setTaskDesc] = useState("");
  const [taskRoleId, setTaskRoleId] = useState("");
  const [taskAssigneeId, setTaskAssigneeId] = useState("");
  const [taskDueAt, setTaskDueAt] = useState<string | null>(null);

  // Add Collaboration Form
  const [collabBitId, setCollabBitId] = useState("");
  const [collabMode, setCollabMode] = useState<"outsourcing" | "mentorship">("outsourcing");
  const [collabRepId, setCollabRepId] = useState("");
  const [collabDesc, setCollabDesc] = useState("");

  // Add Member & Role Forms + Event Edit Form
  const [newMemberId, setNewMemberId] = useState("");
  const [newRoleTitle, setNewRoleTitle] = useState("");
  const [newRoleMentorId, setNewRoleMentorId] = useState("");
  const [roleMemberSelect, setRoleMemberSelect] = useState<Record<string, string>>({});
  const [editOpen, setEditOpen] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editOwnerId, setEditOwnerId] = useState("");

  const loadData = useCallback(async () => {
    if (!eventId || !me) return;
    const scope = me.circles.find(c=>c.id===eventId);
    if (!scope?.permissions.canView) {
      setNotFoundError("دسترسی به این رویداد ندارید.");
      setEventCircle(null);
      setLoading(false);
      return;
    }
    const mayPlan = scope.permissions.canManageCircle || scope.mentoredRoleIds.length > 0;
    try {
      const [circlesRes, detailRes, tasksRes, planRes, removedRes, collabRes, reqRes] =
        await Promise.all([
          fetch("/api/circles", { cache: "no-store" }),
          fetch(`/api/circles/${encodeURIComponent(eventId)}`, { cache: "no-store" }),
          fetch(`/api/tasks?eventId=${encodeURIComponent(eventId)}`, { cache: "no-store" }),
          mayPlan ? fetch(`/api/planning?eventId=${encodeURIComponent(eventId)}`, { cache: "no-store" }) : null,
          fetch("/api/planning", { cache: "no-store" }),
          fetch(`/api/collaborations?circleId=${encodeURIComponent(eventId)}`, {
            cache: "no-store",
          }),
          fetch("/api/requests", { cache: "no-store" }),
        ]);

      if (!detailRes.ok) {
        const err = await detailRes.json().catch(() => ({}));
        setNotFoundError(err.error || "رویداد یافت نشد یا دسترسی ندارید.");
        setEventCircle(null);
        return;
      }

      const detail = await detailRes.json();
      const allCircles: CircleSummary[] = circlesRes.ok
        ? (await circlesRes.json()).circles ?? []
        : [];
      setCircles(allCircles);

      const foundSummary = allCircles.find((c) => c.id === eventId);
      const circleObj: CircleSummary = {
        ...(detail.circle as CircleSummary),
        permissions: foundSummary?.permissions ?? {
          canView: true,
          canManageCircle: Boolean(me?.circles.find((c) => c.id === eventId)?.permissions.canManageCircle),
        },
      };
      setEventCircle(circleObj);
      setEditTitle(circleObj.title);
      setEditDesc(circleObj.description);
      setEditOwnerId(circleObj.ownerId);
      setNotFoundError(null);

      const activeMembers: CircleMemberRow[] = (detail.members ?? []).filter(
        (m: CircleMemberRow) => !m.leftAt
      );
      if (
        circleObj.ownerId &&
        !activeMembers.some((m) => m.userId === circleObj.ownerId)
      ) {
        const ownerUser = me?.members.find((u) => u.id === circleObj.ownerId);
        activeMembers.unshift({
          userId: circleObj.ownerId,
          fullName: ownerUser?.fullName ?? "مسئول رویداد",
          leftAt: null,
        });
      }
      setMembers(activeMembers);
      let loadedRoles: CircleRoleRow[] = detail.roles ?? [];
      if (loadedRoles.length === 0) {
        const rolesRes = await fetch("/api/roles", { cache: "no-store" }).catch(() => null);
        if (rolesRes?.ok) {
          const rd = await rolesRes.json();
          const scopedRoles = (rd.roles ?? []).filter(
            (r: { circleId: string; isMyMentoredRole?: boolean }) =>
              r.circleId === eventId && r.isMyMentoredRole
          );
          loadedRoles = scopedRoles;
          if (activeMembers.length === 0) {
            const memMap = new Map<string, CircleMemberRow>();
            for (const sr of scopedRoles) {
              for (const rm of sr.members ?? []) {
                memMap.set(rm.userId, { userId: rm.userId, fullName: rm.fullName, leftAt: null });
              }
            }
            setMembers(Array.from(memMap.values()));
          }
        }
      }
      setRoles(loadedRoles);

      if (tasksRes.ok) {
        const td = await tasksRes.json();
        setRawTasks(td.tasks ?? []);
      }
      if (planRes?.ok) {
        const pd = await planRes.json();
        setIncomplete(Boolean(pd.incomplete));
        setEdges(pd.edges ?? []);
      } else {
        setIncomplete(true);
        setEdges([]);
      }
      if (removedRes.ok) {
        const rd = await removedRes.json();
        setRemovedTasks(
          (rd.removed ?? []).filter((t: RawEventTask) => t.eventId === eventId)
        );
      }
      if (collabRes.ok) {
        const cd = await collabRes.json();
        setCollaborations(cd.collaborations ?? []);
      }
      if (reqRes.ok) {
        const rq = await reqRes.json();
        setPendingRequestTaskIds(
          new Set(
            (rq.requests ?? [])
              .filter((r: { status: string }) => r.status === "pending")
              .map((r: { taskId: string }) => r.taskId)
          )
        );
      }
    } finally {
      setLoading(false);
    }
  }, [eventId, me]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setBoard(new URLSearchParams(window.location.search).get("view")==="board");
    const taskParam = new URLSearchParams(window.location.search).get("task");
    if (taskParam) {
      setFocusedTaskId(taskParam);
    }
  }, [eventId]);

  useEffect(() => {
    void loadData();
    const onRefresh = () => void loadData();
    window.addEventListener("bitok:data-changed", onRefresh);
    return () => window.removeEventListener("bitok:data-changed", onRefresh);
  }, [loadData]);

  const meCircle = useMemo(
    () => me?.circles.find((c) => c.id === eventId),
    [me?.circles, eventId]
  );
  const mentoredRoleIds = useMemo(
    () => meCircle?.mentoredRoleIds ?? [],
    [meCircle?.mentoredRoleIds]
  );

  const isEventActive = eventCircle?.status === "active" && (!eventCircle.termId || eventCircle.termId === me?.activeTerm?.id);
  const canManageCircle = Boolean(
    meCircle?.permissions.canManageCircle ?? eventCircle?.permissions.canManageCircle
  );
  const canCreateTask = isEventActive && (canManageCircle || mentoredRoleIds.length > 0);
  const isMentorView = !canManageCircle && mentoredRoleIds.length > 0;

  const selectableRolesForCreate = canManageCircle
    ? roles
    : roles.filter((r) => mentoredRoleIds.includes(r.id));

  useEffect(() => {
    if (!canManageCircle && mentoredRoleIds.length > 0 && !taskRoleId) {
      setTaskRoleId(mentoredRoleIds[0]);
    }
  }, [canManageCircle, mentoredRoleIds, taskRoleId]);

  const parentCircle = useMemo(
    () => circles.find((c) => c.id === eventCircle?.parentId) ?? null,
    [circles, eventCircle?.parentId]
  );
  const bitCircles = useMemo(
    () => circles.filter((c) => c.kind === "bit"),
    [circles]
  );

  // Critical Path computation from real v2 tasks & planning edges
  const { analysis, archifyWorkflow } = useMemo(() => {
    if (!eventCircle) {
      return { analysis: null, archifyWorkflow: {} };
    }
    const bitName = parentCircle?.title ?? eventCircle.title;
    const bitId = parentCircle?.id ?? eventCircle.id;
    const bitColor = "#254EDB";

    const cpTasks: CriticalPathTaskInput[] = rawTasks.map((t) => {
      const rel = formatRelativeJalali(t.dueAt);
      const cpStatus: TaskStatus =
        t.status === "paused"
          ? "blocked"
          : t.status === "unassigned"
            ? "in_progress"
            : t.status;
      return {
        id: t.id,
        title: t.title,
        bitId,
        bitName,
        bitColor,
        status: cpStatus,
        priority: "normal",
        assigneeName: t.assigneeName,
        durationDays: incomplete ? null : t.durationDays,
        deadline: t.dueAt,
        createdAt: t.createdAt,
        isOverdue: rel.isOverdue && t.status !== "completed" && t.status !== "cancelled",
        pauseReason: t.status === "paused" ? "متوقف" : null,
      };
    });

    const computed = computeEventCriticalPath({
      event: {
        id: eventCircle.id,
        name: eventCircle.title,
        color: bitColor,
        description: eventCircle.description,
        targetDate: null,
      },
      tasks: cpTasks,
      edges: edges.map((e) => ({ fromTaskId: e.requiresId, toTaskId: e.taskId })),
    });
    return {
      analysis: computed,
      archifyWorkflow: buildArchifyWorkflowJson(computed),
    };
  }, [eventCircle, parentCircle, rawTasks, edges, incomplete]);

  const rawById = useMemo(
    () => new Map(rawTasks.map((t) => [t.id, t])),
    [rawTasks]
  );

  const { hydratedTasks, v2MetaById, eligibleMembersByTaskId } = useMemo(() => {
    const meta: Record<string, V2TaskTableMeta> = {};
    const membersOpts = members.map((m) => ({ id: m.userId, fullName: m.fullName }));
    const eligible: Record<string, Array<{ id: string; fullName: string }>> = {};
    const list: HydratedTask[] = rawTasks.map((t) => {
      meta[t.id] = {
        status: t.status,
        label: V2_STATUS_META[t.status].label,
        pillClass: V2_STATUS_META[t.status].pillClass,
        hasPendingRequest: pendingRequestTaskIds.has(t.id),
        roleTitle: t.roleTitle ?? null,
        isLocked: !isEventActive,
      };
      eligible[t.id] = t.roleId ? membersOpts.filter(m =>
        roles.find(r => r.id === t.roleId)?.members?.some(rm => rm.userId === m.id)) : membersOpts;
      return normalizeTaskForUi(
        {
          ...t,
          bitId: parentCircle?.id ?? eventCircle?.id ?? "",
          bitName: parentCircle?.title ?? "انجمن",
        },
        selectedTermId ?? ""
      );
    });
    return { hydratedTasks: list, v2MetaById: meta, eligibleMembersByTaskId: eligible };
  }, [rawTasks, roles, members, pendingRequestTaskIds, isEventActive, parentCircle, eventCircle?.id, selectedTermId]);

  const teamGroups = useMemo(() => {
    const groups = new Map<string | null, HydratedTask[]>();
    for (const task of hydratedTasks) {
      const key = rawById.get(task.id)?.roleId ?? null;
      const group = groups.get(key);
      if (group) group.push(task);
      else groups.set(key, [task]);
    }
    return Array.from(groups.entries());
  }, [hydratedTasks, rawById]);

  const canManageTask = useCallback(
    (task: HydratedTask) => {
      if (!isEventActive) return false;
      if (canManageCircle) return true;
      const rt = rawById.get(task.id);
      return Boolean(rt?.roleId && mentoredRoleIds.includes(rt.roleId));
    },
    [isEventActive, canManageCircle, rawById, mentoredRoleIds]
  );

  const canCompleteTask = useCallback(
    (task: HydratedTask) => {
      const rt = rawById.get(task.id);
      if (!isEventActive || !rt || rt.status === "cancelled" || !rt.assigneeId) return false;
      return canManageTask(task) || rt.assigneeId === me?.user.id;
    },
    [isEventActive, rawById, canManageTask, me?.user.id]
  );

  const updateDependencies = async (taskId: string, nextRequires: string[], days?: number, deadline?: string) => {
    const rt = rawById.get(taskId);
    if (!rt) return;
    const due = deadline || rt.dueAt;
    const durationDays = days ?? rt.durationDays;
    if (!durationDays || !due || !Number.isFinite(Date.parse(due))) {
      showToast("ابتدا مدت و موعد تسک را ثبت کنید.", "error");
      return;
    }
    const dueIso = new Date(due).toISOString();
    const res = await fetch("/api/planning", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "plan",
        id: taskId,
        durationDays,
        dueAt: dueIso,
        requires: nextRequires,
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      showToast(d.error || "ثبت وابستگی ممکن نشد.", "error");
      return;
    }
    showToast("وابستگی مسیر بحرانی به‌روزرسانی شد.", "success");
    await loadData();
  };

  const handleAddDependencyDirect = async (dependsOnTaskId: string, taskId: string) => {
    const current = edges.filter((e) => e.taskId === taskId).map((e) => e.requiresId);
    if (current.includes(dependsOnTaskId)) return;
    await updateDependencies(taskId, [...current, dependsOnTaskId]);
  };

  const handleRemoveDependency = async (dependsOnTaskId: string, taskId: string) => {
    const current = edges
      .filter((e) => e.taskId === taskId && e.requiresId !== dependsOnTaskId)
      .map((e) => e.requiresId);
    await updateDependencies(taskId, current);
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/circles/${encodeURIComponent(eventId)}/tasks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: taskTitle.trim(),
          description: taskDesc.trim(),
          roleId: taskRoleId || null,
          assigneeId: taskAssigneeId || null,
          dueAt: taskDueAt,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(d.error || "ساخت تسک ناموفق بود.", "error");
        return;
      }
      setTaskTitle("");
      setTaskDesc("");
      setTaskDueAt(null);
      showToast("تسک جدید در رویداد ثبت شد.", "success");
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  const handleSoftDeleteTask = async (taskId: string) => {
    setBusy(true);
    try {
      const res = await fetch("/api/planning", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "remove", id: taskId }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(d.error || "حذف تسک ممکن نشد.", "error");
        return;
      }
      showToast("تسک به فهرست حذف‌شده‌های رویداد منتقل شد.", "info");
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreTask = async (taskId: string) => {
    setBusy(true);
    try {
      const res = await fetch("/api/planning", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "restore", id: taskId }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(d.error || "بازیابی تسک ممکن نشد.", "error");
        return;
      }
      showToast("تسک بازیابی شد.", "success");
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  const handleToggleComplete = async (task: HydratedTask) => {
    const rt = rawById.get(task.id);
    if (!rt) return;
    if (rt.status === "completed") {
      showToast("برای تغییر مجدد تسک تکمیل‌شده از جزئیات تسک استفاده کنید.", "info");
      return;
    }
    const res = await fetch(`/api/tasks/${encodeURIComponent(task.id)}/complete`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      showToast(d.error || "تکمیل تسک مجاز نبود.", "error");
      return;
    }
    showToast("تسک تکمیل شد.", "success");
    await loadData();
  };

  const handleInlineAssign = async (taskId: string, assigneeId: string | null) => {
    const res = await fetch(`/api/tasks/${encodeURIComponent(taskId)}/assign`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ assigneeId }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      showToast(d.error || "تغییر مسئول ناموفق بود.", "error");
      return;
    }
    showToast("مسئول تسک تغییر کرد.", "success");
    await loadData();
  };

  const handleCreateCollaboration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventCircle?.parentId || !collabBitId || collabDesc.trim().length < 2) return;
    setBusy(true);
    try {
      const res = await fetch("/api/collaborations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventId,
          requestingBitId: eventCircle.parentId,
          providingBitId: collabBitId,
          mode: collabMode,
          representativeId: collabRepId || null,
          description: collabDesc.trim(),
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(d.error || "ثبت همکاری ناموفق بود.", "error");
        return;
      }
      setCollabDesc("");
      setCollabRepId("");
      showToast("همکاری بین‌بیتی ثبت شد.", "success");
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMemberId) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/circles/${encodeURIComponent(eventId)}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: newMemberId }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(d.error || "افزودن عضو ناموفق بود.", "error");
        return;
      }
      setNewMemberId("");
      showToast("عضو به رویداد اضافه شد.", "success");
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoleTitle.trim()) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/circles/${encodeURIComponent(eventId)}/roles`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: newRoleTitle.trim(),
          mentorId: newRoleMentorId || null,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(d.error || "ایجاد نقش ناموفق بود.", "error");
        return;
      }
      setNewRoleTitle("");
      setNewRoleMentorId("");
      showToast("نقش کاری جدید ساخته شد.", "success");
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEventMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventCircle || !editTitle.trim()) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/circles/${encodeURIComponent(eventId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editTitle.trim(),
          description: editDesc.trim(),
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(d.error || "ویرایش مشخصات رویداد ناموفق بود.", "error");
        return;
      }
      if (editOwnerId && editOwnerId !== eventCircle.ownerId) {
        const ownerRes = await fetch(`/api/circles/${encodeURIComponent(eventId)}/owner`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ownerId: editOwnerId }),
        });
        const od = await ownerRes.json().catch(() => ({}));
        if (!ownerRes.ok) {
          showToast(od.error || "تغییر کوردینیتور ناموفق بود.", "error");
          await loadData();
          return;
        }
      }
      showToast("مشخصات رویداد به‌روزرسانی شد.", "success");
      setEditOpen(false);
      await loadData();
      await refreshMe();
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveMember = async (userId: string) => {
    setBusy(true);
    try {
      const res = await fetch(
        `/api/circles/${encodeURIComponent(eventId)}/members/${encodeURIComponent(userId)}`,
        { method: "DELETE" }
      );
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(d.error || "حذف عضو ممکن نشد.", "error");
        return;
      }
      showToast("عضو از رویداد خارج شد.", "info");
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  const handleAddRoleMember = async (roleId: string, userId: string) => {
    if (!userId) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/roles/${encodeURIComponent(roleId)}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(d.error || "افزودن عضو به نقش ناموفق بود.", "error");
        return;
      }
      setRoleMemberSelect((prev) => ({ ...prev, [roleId]: "" }));
      showToast("عضو به نقش اضافه شد.", "success");
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveRoleMember = async (roleId: string, userId: string) => {
    setBusy(true);
    try {
      const res = await fetch(
        `/api/roles/${encodeURIComponent(roleId)}/members/${encodeURIComponent(userId)}`,
        { method: "DELETE" }
      );
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(d.error || "حذف عضو از نقش ناموفق بود.", "error");
        return;
      }
      showToast("عضو از نقش حذف شد.", "info");
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  const handleLifecycle = async (action: "complete" | "archive" | "restore") => {
    setBusy(true);
    try {
      const res = await fetch(`/api/circles/${encodeURIComponent(eventId)}/${action}`, {
        method: "POST",
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(d.error || "تغییر وضعیت رویداد ناموفق بود.", "error");
        return;
      }
      showToast(
        action === "complete" ? "رویداد تکمیل شد." : action === "restore" ? "رویداد بازگردانده شد." : "رویداد آرشیو شد.",
        "success"
      );
      await loadData();
      await refreshMe();
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteEvent = async () => {
    if (!window.confirm("این رویداد و همهٔ تسک‌ها، تیم‌ها و سوابق وابسته برای همیشه حذف می‌شوند. ادامه می‌دهید؟")) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/circles/${encodeURIComponent(eventId)}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return showToast(data.error || "حذف رویداد ممکن نشد.", "error");
      await refreshMe();
      router.push("/events");
    } finally {
      setBusy(false);
    }
  };

  const moveSelectedTasks = async () => {
    if (!selectedTaskIds.length || !bulkRoleId) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/circles/${encodeURIComponent(eventId)}/tasks/bulk-role`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ taskIds: selectedTaskIds, roleId: bulkRoleId }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) return showToast(data.error || "انتقال تسک‌ها انجام نشد.", "error");
      setSelectedTaskIds([]);
      setBulkRoleId("");
      await loadData();
      showToast("تسک‌ها به تیم منتقل شدند.", "success");
    } finally { setBusy(false); }
  };

  if (loading) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-8 w-56 rounded-lg" />
        <Skeleton className="h-36 rounded-2xl" />
        <Skeleton className="h-64 rounded-2xl" />
      </div>
    );
  }

  if (!eventCircle || !analysis || notFoundError) {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-1.5 text-xs text-[var(--ink-muted)]">
          <Link href="/events" className="hover:text-[var(--ink-primary)]">
            رویدادها
          </Link>
        </div>
        <EmptyState
          icon={GitBranch}
          title={notFoundError || "رویداد یافت نشد"}
          description="ممکن است این رویداد حذف شده باشد یا در این دایره دسترسی نداشته باشید."
          action={
            <Link href="/events">
              <Button variant="secondary" size="sm">
                بازگشت به رویدادها
              </Button>
            </Link>
          }
        />
      </div>
    );
  }

  const healthMeta = HEALTH_PILL_META[analysis.healthStatus];
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const dashOffset =
    circumference - (Math.max(0, Math.min(100, analysis.healthScore)) / 100) * circumference;
  const nonMembers = (me?.members ?? []).filter(
    (u) => !members.some((m) => m.userId === u.id)
  );

  return (
    <div className="space-y-6">
      {/* Breadcrumb + Lifecycle Controls */}
      <nav className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
        <div className="flex items-center gap-1.5">
          <Link href="/events" className="hover:text-[var(--ink-primary)]">
            رویدادها
          </Link>
          <ChevronLeft className="h-3.5 w-3.5 text-[var(--ink-subtle)]" />
          <span className="font-semibold text-[var(--ink-primary)]">
            {eventCircle.title}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManageCircle && isEventActive && (
            <>
              <Button
                size="sm"
                variant="secondary"
                disabled={busy}
                onClick={() => setEditOpen((v) => !v)}
              >
                <Pencil className="h-3.5 w-3.5" />
                <span>ویرایش رویداد</span>
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => void handleLifecycle("complete")}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>تکمیل رویداد</span>
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => void handleLifecycle("archive")}
              >
                <Archive className="h-3.5 w-3.5" />
                <span>آرشیو</span>
              </Button>
            </>
          )}
          {canManageCircle && eventCircle?.status === "archived" && (
            <Button size="sm" variant="outline" disabled={busy} onClick={() => void handleLifecycle("restore")}>بازگردانی از آرشیو</Button>
          )}
          {canManageCircle && (
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => void handleDeleteEvent()}>
              <Trash2 className="h-3.5 w-3.5" /><span>حذف دائمی رویداد</span>
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={()=>{
            setBoard(!board);
            document.getElementById("event-tasks")?.scrollIntoView({block:"start"});
          }}>
            <ListChecks className="h-3.5 w-3.5" />
            <span>{board?"جدول تسک‌ها":"بورد تسک‌ها"}</span>
          </Button>
        </div>
      </nav>

      {canManageCircle && eventCircle?.status==="completed" && (!eventCircle.termId || me?.activeTerm?.id===eventCircle.termId) &&
        <Button size="sm" onClick={()=>void handleLifecycle("archive")}>آرشیو رویداد</Button>}
      {/* Hero Health Card */}
      {editOpen && canManageCircle && isEventActive && (
        <form
          onSubmit={handleSaveEventMeta}
          className="rounded-2xl border border-[var(--accent)]/40 bg-[var(--bg-surface)] p-4 space-y-3"
        >
          <div className="text-xs font-bold text-[var(--ink-primary)]">
            ویرایش مشخصات و کوردینیتور رویداد
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-[11px] text-[var(--ink-muted)] mb-1">
                عنوان رویداد
              </label>
              <input
                required
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="h-8 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs outline-none focus:border-[var(--accent)]"
              />
            </div>
            {(me?.permissions.isSecretary || Boolean(parentCircle?.permissions.canManageCircle)) && (
              <div>
                <label className="block text-[11px] text-[var(--ink-muted)] mb-1">
                  مسئول رویداد (Coordinator)
                </label>
                <select
                  value={editOwnerId}
                  onChange={(e) => setEditOwnerId(e.target.value)}
                  className="h-8 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-xs outline-none"
                >
                  {(me?.members ?? []).map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.fullName}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
          <div>
            <label className="block text-[11px] text-[var(--ink-muted)] mb-1">توضیح</label>
            <textarea
              rows={2}
              value={editDesc}
              onChange={(e) => setEditDesc(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2 text-xs outline-none focus:border-[var(--accent)]"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => setEditOpen(false)}>
              انصراف
            </Button>
            <Button type="submit" size="sm" disabled={busy || !editTitle.trim()}>
              ذخیره تغییرات
            </Button>
          </div>
        </form>
      )}

      {!isMentorView && <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2.5 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-bold text-[var(--ink-primary)]">
                {eventCircle.title}
              </h1>
              <Badge className={healthMeta.pillClass}>
                <Activity className="h-3 w-3" />
                <span>{analysis.healthLabel}</span>
              </Badge>
              {parentCircle && (
                <Badge className="bg-[var(--bg-recessed)] text-[var(--ink-muted)] border-[var(--border-hairline)]">
                  بیت اصلی: {parentCircle.title}
                </Badge>
              )}
              {!isEventActive && (
                <Badge className="bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300">
                  <Lock className="h-3 w-3" />
                  <span>{eventCircle.status === "completed" ? "تکمیل‌شده" : "آرشیوشده"}</span>
                </Badge>
              )}
            </div>
            {eventCircle.description && (
              <p className="text-xs sm:text-sm text-[var(--ink-muted)] leading-6 max-w-2xl">
                {eventCircle.description}
              </p>
            )}
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-4 lg:gap-5 border-t lg:border-t-0 lg:border-r border-[var(--border-hairline)] pt-4 lg:pt-0 lg:pr-6">
            <div className="flex items-center gap-3.5 shrink-0">
              <div className="relative h-20 w-20 flex items-center justify-center">
                <svg className="h-20 w-20 -rotate-90" viewBox="0 0 84 84">
                  <circle cx="42" cy="42" r={radius} fill="none" stroke="var(--bg-recessed)" strokeWidth="7" />
                  <motion.circle
                    cx="42"
                    cy="42"
                    r={radius}
                    fill="none"
                    stroke={healthMeta.ringStroke}
                    strokeWidth="7"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    initial={{ strokeDashoffset: circumference }}
                    animate={{ strokeDashoffset: dashOffset }}
                    transition={{ duration: 0.65, ease: "easeOut" }}
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center tabular-nums">
                  <span className="text-lg font-extrabold text-[var(--ink-primary)] leading-none">
                    {toPersianDigits(analysis.healthScore)}٪
                  </span>
                  <span className="text-[10px] text-[var(--ink-muted)] mt-0.5">سلامت</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 flex-1 tabular-nums">
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2.5">
                <div className="text-[11px] text-[var(--ink-muted)]">تسک‌های فعال</div>
                <div className="mt-1 text-base font-bold">{toPersianDigits(analysis.stats.total)}</div>
              </div>
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2.5">
                <div className="text-[11px] text-[var(--ink-muted)]">مسیر بحرانی</div>
                <div className="mt-1 text-base font-bold">{toPersianDigits(analysis.criticalPathIds.length)} گره</div>
              </div>
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2.5">
                <div className="text-[11px] text-[var(--ink-muted)]">مسدود بحرانی</div>
                <div className="mt-1 text-base font-bold">{toPersianDigits(analysis.stats.criticalBlocked)}</div>
              </div>
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2.5">
                <div className="text-[11px] text-[var(--ink-muted)]">پیشرفت</div>
                <div className="mt-1 text-base font-bold">{toPersianDigits(analysis.progress)}٪</div>
              </div>
            </div>
          </div>
        </div>
      </section>}

      {/* Diagnostics */}
      {!isMentorView && analysis.healthReasons.length > 0 && (
        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-3 flex flex-wrap items-center gap-2">
          {analysis.healthReasons.map((reason, idx) => (
            <span
              key={idx}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1 text-xs"
            >
              <AlertTriangle className={`h-3.5 w-3.5 ${healthMeta.iconColor}`} />
              <span>{reason}</span>
            </span>
          ))}
        </section>
      )}

      {/* Event Tasks Management (Create, Edit, Tick Complete, Requests, Soft-Delete) */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[var(--ink-primary)]">
            مدیریت تسک‌های رویداد ({toPersianDigits(hydratedTasks.length)})
          </h2>
          <span className="text-[11px] text-[var(--ink-muted)]">
            برای ویرایش، زیرتسک، یا ثبت/بررسی درخواست وقفه و انصراف روی عنوان تسک کلیک کنید
          </span>
        </div>

        {canManageCircle && isEventActive && roles.length > 0 && rawTasks.length > 0 && (
          <details className="rounded-xl border border-[var(--border-hairline)] p-3 text-xs">
            <summary className="cursor-pointer font-semibold">انتقال چند تسک به تیم منتور</summary>
            <div className="mt-3 flex max-h-40 flex-wrap gap-2 overflow-auto">
              {rawTasks.map((task) => (
                <label key={task.id} className="flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] px-2 py-1">
                  <input type="checkbox" checked={selectedTaskIds.includes(task.id)} onChange={(event) =>
                    setSelectedTaskIds((current) => event.target.checked ? [...current, task.id] : current.filter((id) => id !== task.id))} />
                  {task.title}
                </label>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <select aria-label="تیم مقصد" value={bulkRoleId} onChange={(event) => setBulkRoleId(event.target.value)} className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2">
                <option value="">انتخاب تیم مقصد</option>
                {roles.filter((role) => role.mentorId).map((role) => <option key={role.id} value={role.id}>{role.title}</option>)}
              </select>
              <Button size="sm" disabled={busy || !selectedTaskIds.length || !bulkRoleId} onClick={() => void moveSelectedTasks()}>انتقال تسک‌ها</Button>
            </div>
          </details>
        )}

        {canCreateTask && (
          <form
            onSubmit={handleCreateTask}
            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 space-y-2.5"
          >
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="+ عنوان تسک جدید در این رویداد..."
                className="h-9 flex-1 min-w-[200px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs outline-none focus:border-[var(--accent)]"
              />
              <select
                value={taskRoleId}
                onChange={(e) => {setTaskRoleId(e.target.value); setTaskAssigneeId("");}}
                className="h-9 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs outline-none"
              >
                {canManageCircle && <option value="">بدون نقش کاری</option>}
                {selectableRolesForCreate.map((r) => (
                  <option key={r.id} value={r.id}>
                    نقش: {r.title}
                  </option>
                ))}
              </select>
              <select
                value={taskAssigneeId}
                onChange={(e) => setTaskAssigneeId(e.target.value)}
                className="h-9 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs outline-none"
              >
                <option value="">مسئول: بدون مسئول</option>
                {members.filter(m => !taskRoleId || roles.find(r=>r.id===taskRoleId)?.members?.some(rm=>rm.userId===m.userId)).map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.fullName}
                  </option>
                ))}
              </select>
              <JalaliDatePicker value={taskDueAt} onChange={setTaskDueAt} compact />
              <Button type="submit" size="sm" disabled={busy || !taskTitle.trim()}>
                <Plus className="h-3.5 w-3.5" />
                <span>افزودن تسک</span>
              </Button>
            </div>
            <input
              value={taskDesc}
              onChange={(e) => setTaskDesc(e.target.value)}
              placeholder="توضیح تسک (اختیاری)..."
              className="h-8 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs outline-none focus:border-[var(--accent)]"
            />
          </form>
        )}

        {hydratedTasks.length === 0 ? (
          <p className="text-xs text-[var(--ink-muted)] py-3">
            هنوز تسکی برای این رویداد ثبت نشده است.
          </p>
        ) : (
          <div id="event-tasks" className="space-y-3 scroll-mt-24">
            {teamGroups.map(([roleId, tasks]) => (
              <section key={roleId ?? "general"} className="space-y-2">
                <h3 className="font-semibold text-sm">{roleId ? roles.find(r => r.id === roleId)?.title ?? rawById.get(tasks[0].id)?.roleTitle ?? "تیم رویداد" : "تسک‌های عمومی رویداد"}</h3>
            {board ? <KanbanBoard tasks={tasks}
              v2Columns={(Object.keys(V2_STATUS_META) as V2Status[]).map((id,i)=>({
                id,title:V2_STATUS_META[id].label,dotColor:["#5272ef","#d97706","#0d9488","#64748b","#dc2626"][i],
                items:tasks.filter(t=>rawById.get(t.id)?.status===id)
              }))}
              canDragTaskOverride={canCompleteTask}
              onSelectTask={setFocusedTaskId}
              onDropV2Status={(t,status)=>{if(status==="completed" && canCompleteTask(t)) void handleToggleComplete(t);else setFocusedTaskId(t.id)}}
              onDropTransition={()=>{}}
              onQuickComplete={t=>{if(canCompleteTask(t)) void handleToggleComplete(t);else setFocusedTaskId(t.id)}} />
            : <TaskTable
              tasks={tasks}
              v2MetaById={v2MetaById}
              canManageTask={canManageTask}
              canCompleteTask={canCompleteTask}
              eligibleMembersByTaskId={eligibleMembersByTaskId}
              onSelectTask={(id) => setFocusedTaskId(id)}
              onToggleComplete={handleToggleComplete}
              onInlineAssign={handleInlineAssign}
            />}
              </section>
            ))}

            {canManageCircle && isEventActive && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-[var(--ink-muted)]">حذف سریع تسک:</span>
                {rawTasks.map((rt) => (
                  <button
                    key={rt.id}
                    type="button"
                    disabled={busy}
                    onClick={() => void handleSoftDeleteTask(rt.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1 text-[11px] text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span className="truncate max-w-[140px]">{rt.title}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {canManageCircle && removedTasks.length > 0 && (
          <div className="rounded-xl border border-dashed border-[var(--border-hairline)] bg-[var(--bg-canvas)]/60 p-3 space-y-2">
            <div className="text-xs font-semibold text-[var(--ink-muted)]">
              تسک‌های حذف‌شده ({toPersianDigits(removedTasks.length)})
            </div>
            <div className="flex flex-wrap gap-2">
              {removedTasks.map((rt) => (
                <div
                  key={rt.id}
                  className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                >
                  <span>{rt.title}</span>
                  {isEventActive && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleRestoreTask(rt.id)}
                      className="inline-flex items-center gap-1 text-[var(--accent)] font-semibold hover:underline cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>بازیابی</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Dedicated Inter-Bit Collaborations Section */}
      {!isMentorView && <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Handshake className="h-4 w-4 text-[var(--accent)]" />
          <h2 className="text-sm font-bold text-[var(--ink-primary)]">
            همکاری‌های بین‌بیتی ({toPersianDigits(collaborations.length)})
          </h2>
        </div>

        {collaborations.length === 0 ? (
          <p className="text-xs text-[var(--ink-muted)]">
            هنوز همکاری بین‌بیتی برای این رویداد ثبت نشده است.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {collaborations.map((col) => (
              <div
                key={col.id}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 space-y-1.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-[var(--ink-primary)]">
                    {col.requestingBitTitle} ← {col.providingBitTitle}
                  </span>
                  <Badge className="bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent)]/30">
                    {col.mode === "outsourcing" ? "برون‌سپاری" : "همکاری آموزشی"}
                  </Badge>
                </div>
                <p className="text-[var(--ink-muted)]">{col.description}</p>
                {col.representativeName && (
                  <div className="text-[11px] text-[var(--ink-subtle)]">
                    نمایندهٔ همکاری: {col.representativeName}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {canManageCircle && isEventActive && parentCircle?.kind === "bit" && (
          <form
            onSubmit={handleCreateCollaboration}
            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 flex flex-wrap items-center gap-2"
          >
            <select
              required
              value={collabBitId}
              onChange={(e) => setCollabBitId(e.target.value)}
              className="h-8 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 text-xs outline-none"
            >
              <option value="">انتخاب بیت همکار...</option>
              {bitCircles
                .filter((b) => b.id !== parentCircle.id)
                .map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.title}
                  </option>
                ))}
            </select>
            <select
              value={collabMode}
              onChange={(e) => setCollabMode(e.target.value as "outsourcing" | "mentorship")}
              className="h-8 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 text-xs outline-none"
            >
              <option value="outsourcing">برون‌سپاری</option>
              <option value="mentorship">همکاری آموزشی</option>
            </select>
            <select
              value={collabRepId}
              onChange={(e) => setCollabRepId(e.target.value)}
              className="h-8 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 text-xs outline-none"
            >
              <option value="">نماینده (اختیاری)</option>
              {members.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.fullName}
                </option>
              ))}
            </select>
            <input
              required
              value={collabDesc}
              onChange={(e) => setCollabDesc(e.target.value)}
              placeholder="شرح همکاری بین‌بیتی..."
              className="h-8 flex-1 min-w-[180px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs outline-none"
            />
            <Button type="submit" size="sm" disabled={busy || !collabBitId || collabDesc.trim().length < 2}>
              ثبت همکاری
            </Button>
          </form>
        )}
      </section>}

      {/* Members & Working Roles */}
      {(members.length > 0 || roles.length > 0 || canManageCircle) && (
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-[var(--accent)]" />
              <h2 className="text-sm font-bold">اعضای رویداد ({toPersianDigits(members.length)})</h2>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {members.map((m) => (
                <span
                  key={m.userId}
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs"
                >
                  <span>{m.fullName}</span>
                  {m.userId === eventCircle.ownerId && (
                    <span className="text-[10px] text-[var(--accent)] font-semibold">
                      (کوردینیتور)
                    </span>
                  )}
                  {canManageCircle && isEventActive && m.userId !== eventCircle.ownerId && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleRemoveMember(m.userId)}
                      title="حذف عضو از رویداد"
                      className="text-[var(--ink-subtle)] hover:text-rose-600 cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </span>
              ))}
            </div>
            {canManageCircle && isEventActive && nonMembers.length > 0 && (
              <form onSubmit={handleAddMember} className="flex items-center gap-2 pt-1">
                <select
                  value={newMemberId}
                  onChange={(e) => setNewMemberId(e.target.value)}
                  className="h-8 flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-xs outline-none"
                >
                  <option value="">افزودن عضو به رویداد...</option>
                  {nonMembers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.fullName}
                    </option>
                  ))}
                </select>
                <Button type="submit" size="sm" disabled={busy || !newMemberId}>
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>افزودن</span>
                </Button>
              </form>
            )}
          </div>

          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-3">
            <h2 className="text-sm font-bold">نقش‌های کاری و منتورها ({toPersianDigits(roles.length)})</h2>
            <div className="space-y-2">
              {roles.map((r) => {
                const mentorName =
                  r.mentorName ??
                  me?.members.find((u) => u.id === r.mentorId)?.fullName ??
                  "بدون منتور";
                const roleMem = r.members ?? [];
                const canEditThisRole =
                  isEventActive && (canManageCircle || mentoredRoleIds.includes(r.id));
                const availableForRole = members.filter(
                  (m) => !roleMem.some((rm) => rm.userId === m.userId)
                );
                return (
                  <div
                    key={r.id}
                    className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">{r.title}</span>
                      <span className="text-[var(--ink-muted)]">منتور: {mentorName}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {roleMem.map((rm) => (
                        <span
                          key={rm.userId}
                          className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] px-2 py-0.5 text-[11px]"
                        >
                          <span>{rm.fullName}</span>
                          {canEditThisRole && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleRemoveRoleMember(r.id, rm.userId)}
                              className="text-[var(--ink-subtle)] hover:text-rose-600 cursor-pointer"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          )}
                        </span>
                      ))}
                      {canEditThisRole && availableForRole.length > 0 && (
                        <div className="inline-flex items-center gap-1">
                          <select
                            value={roleMemberSelect[r.id] ?? ""}
                            onChange={(e) =>
                              setRoleMemberSelect((prev) => ({ ...prev, [r.id]: e.target.value }))
                            }
                            className="h-6 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-1.5 text-[11px] outline-none"
                          >
                            <option value="">+ عضو نقش...</option>
                            {availableForRole.map((m) => (
                              <option key={m.userId} value={m.userId}>
                                {m.fullName}
                              </option>
                            ))}
                          </select>
                          {roleMemberSelect[r.id] && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void handleAddRoleMember(r.id, roleMemberSelect[r.id])
                              }
                              className="rounded bg-[var(--accent)] px-2 py-0.5 text-[10px] font-semibold text-white cursor-pointer"
                            >
                              افزودن
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            {canManageCircle && isEventActive && (
              <form onSubmit={handleCreateRole} className="flex flex-wrap items-center gap-2 pt-1">
                <input
                  value={newRoleTitle}
                  onChange={(e) => setNewRoleTitle(e.target.value)}
                  placeholder="عنوان نقش کاری جدید..."
                  className="h-8 flex-1 min-w-[140px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs outline-none"
                />
                <select
                  value={newRoleMentorId}
                  onChange={(e) => setNewRoleMentorId(e.target.value)}
                  className="h-8 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-xs outline-none"
                >
                  <option value="">منتور (اختیاری)</option>
                  {members.map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {m.fullName}
                    </option>
                  ))}
                </select>
                <Button type="submit" size="sm" disabled={busy || !newRoleTitle.trim()}>
                  ساخت نقش
                </Button>
              </form>
            )}
          </div>
        </section>
      )}

      {/* Critical Path Graph */}
      {canManageCircle && isEventActive && (
        <details className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 text-xs">
          <summary className="cursor-pointer font-bold">زمان‌بندی و پیش‌نیازهای تسک‌ها</summary>
          {rawTasks.filter(t=>t.status!=="cancelled").map(t=>(
            <form key={t.id+t.updatedAt} className="mt-3 flex flex-wrap items-center gap-3 border-t border-[var(--border-hairline)] pt-3"
              onSubmit={e=>{e.preventDefault(); const f=new FormData(e.currentTarget);
                void updateDependencies(t.id,f.getAll("requires").map(String),Number(f.get("days")),t.dueAt??undefined)}}>
              <button type="button" className="text-[var(--accent)]" onClick={()=>setFocusedTaskId(t.id)}>{t.title} · {t.dueAt ? formatRelativeJalali(t.dueAt).label : "ثبت موعد"}</button>
              <label>مدت (روز) <input name="days" required min={1} max={3650} type="number" defaultValue={t.durationDays??""} className="h-9 w-20 rounded-lg bg-[var(--bg-canvas)] px-2"/></label>
              <details><summary className="cursor-pointer">پیش‌نیازها</summary>
                {rawTasks.filter(a=>a.id!==t.id && a.status!=="cancelled").map(a=>
                  <label key={a.id} className="block p-1"><input type="checkbox" name="requires" value={a.id} defaultChecked={edges.some(e=>e.taskId===t.id && e.requiresId===a.id)}/> {a.title}</label>)}
              </details>
              <Button size="sm" type="submit" disabled={!t.dueAt}>ذخیره</Button>
            </form>))}
        </details>)}
      {(canManageCircle || mentoredRoleIds.length > 0) && (analysis.criticalPathIds.length ? <CriticalPathGraph
        analysis={analysis}
        archifyWorkflow={archifyWorkflow}
        onOpenTask={setFocusedTaskId}
        canManageDeps={canManageCircle && isEventActive}
        availableTasks={rawTasks.map((t) => ({
          id: t.id,
          title: t.title,
          bitName: parentCircle?.title ?? eventCircle.title,
          status: (t.status === "paused"
            ? "blocked"
            : t.status === "unassigned"
              ? "in_progress"
              : t.status) as TaskStatus,
        }))}
        onAddDependency={handleAddDependencyDirect}
        onRemoveDependency={handleRemoveDependency}
      /> : <p className="text-xs text-[var(--ink-muted)]">برای نمایش مسیر بحرانی، مدت، موعد و پیش‌نیازهای معتبر در محدودهٔ دسترسی شما لازم است.</p>)}

      <TaskDetailDrawer
        taskId={focusedTaskId}
        v2Mode
        onClose={() => setFocusedTaskId(null)}
        onChanged={loadData}
        onSelectTask={setFocusedTaskId}
      />
    </div>
  );
}
