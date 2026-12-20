"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  Archive,
  CalendarPlus,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  FolderKanban,
  GitBranch,
  Handshake,
  Lock,
  Sparkles,
} from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatRelativeJalali, toPersianDigits } from "@/lib/jalali";
import { useApp } from "@/components/providers/app-context";
import { useToast } from "@/components/ui/toast";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { QuickTaskBar, type V2ManageableEventOption } from "@/components/tasks/quick-task-bar";
import {
  FilterBar,
  type QuickFilterKey,
  type TaskViewMode,
} from "@/components/tasks/filter-bar";
import { KanbanBoard } from "@/components/tasks/kanban-board";
import { TaskTable, type V2TaskTableMeta } from "@/components/tasks/task-table";
import {
  JalaliCalendar,
  type CalendarMeetingItem,
} from "@/components/tasks/jalali-calendar";
import { TaskDetailDrawer } from "@/components/tasks/task-detail-drawer";
import { AiDecomposeModal } from "@/components/tasks/ai-decompose-modal";
import type { HydratedTask } from "@/lib/task-queries";

type V2TaskStatus = "in_progress" | "unassigned" | "paused" | "completed" | "cancelled";

interface V2CircleItem {
  id: string;
  parentId: string | null;
  kind: "association" | "bit" | "event" | "workgroup";
  title: string;
  description: string;
  slug: string | null;
  termId: string | null;
  depth: number;
  ownerId: string;
  ownerName?: string;
  status: "active" | "completed" | "archived";
  isDirectOwner: boolean;
  isMember: boolean;
  mentoredRoleIds?: string[];
  permissions: {
    canView: boolean;
    canManageCircle: boolean;
  };
}

interface V2RawTask {
  id: string;
  eventId: string;
  eventTitle?: string;
  parentTaskId: string | null;
  roleId: string | null;
  roleTitle?: string | null;
  title: string;
  description: string;
  assigneeId: string | null;
  assigneeName: string | null;
  status: V2TaskStatus;
  dueAt: string | null;
  createdById: string;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  subtasksTotal?: number;
  subtasksDone?: number;
}

interface V2CollaborationItem {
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

interface V2RequestItem {
  id: string;
  taskId: string;
  kind: "pause" | "withdrawal";
  status: "pending" | "approved" | "rejected" | "reassigned";
}

const BIT_COLORS: Record<string, string> = {
  bitchallenge: "#254EDB",
  bitmedia: "#EC4899",
  bitlearn: "#0D9488",
  bitroad: "#D97706",
  bitalk: "#7C3AED",
  zerobit: "#475569",
};

const V2_STATUS_META: Record<
  V2TaskStatus,
  { label: string; dotColor: string; pillClass: string }
> = {
  in_progress: {
    label: "در حال انجام",
    dotColor: "#254EDB",
    pillClass: "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800",
  },
  unassigned: {
    label: "بدون مسئول",
    dotColor: "#E11D48",
    pillClass: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800",
  },
  paused: {
    label: "متوقف",
    dotColor: "#D97706",
    pillClass: "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800",
  },
  completed: {
    label: "تکمیل‌شده",
    dotColor: "#059669",
    pillClass: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800",
  },
  cancelled: {
    label: "لغوشده",
    dotColor: "#64748B",
    pillClass: "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
  },
};

function getBitColor(slug?: string | null): string {
  return BIT_COLORS[(slug ?? "").toLowerCase()] ?? "#254EDB";
}

function TasksPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { me, selectedTermId, refreshMe } = useApp();
  const { showToast } = useToast();

  const [circles, setCircles] = useState<V2CircleItem[]>([]);
  const [rawTasks, setRawTasks] = useState<V2RawTask[]>([]);
  const [collaborations, setCollaborations] = useState<V2CollaborationItem[]>([]);
  const [requests, setRequests] = useState<V2RequestItem[]>([]);
  const [meetings, setMeetings] = useState<CalendarMeetingItem[]>([]);
  const [membersByCircle, setMembersByCircle] = useState<
    Record<string, Array<{ id: string; fullName: string }>>
  >({});
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [quickFilter, setQuickFilter] = useState<QuickFilterKey>("all");
  const [bitFilter, setBitFilter] = useState("");
  const [tagFilter, setTagFilter] = useState("");
  const [viewMode, setViewMode] = useState<TaskViewMode>("kanban");
  const [focusedTaskId, setFocusedTaskId] = useState<string | null>(null);
  const [aiOpen, setAiOpen] = useState(false);
  const [expandedProjects, setExpandedProjects] = useState<Record<string, boolean>>({});
  const [showClosedEvents, setShowClosedEvents] = useState(false);
  const [lifecycleBusyId, setLifecycleBusyId] = useState<string | null>(null);

  // Create Event Modal state (per §8.1)
  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [newEventName, setNewEventName] = useState("");
  const [newEventDesc, setNewEventDesc] = useState("");
  const [newEventKind, setNewEventKind] = useState<"event" | "workgroup">("event");
  const [newEventParentId, setNewEventParentId] = useState("");
  const [newEventOwnerId, setNewEventOwnerId] = useState("");
  const [newEventMemberIds, setNewEventMemberIds] = useState<string[]>([]);
  const [creatingEvent, setCreatingEvent] = useState(false);

  useEffect(() => {
    const t = searchParams.get("tagId");
    if (t) setTagFilter(t);
    const b = searchParams.get("bitId");
    if (b) setBitFilter(b);
    if (searchParams.get("mine") === "true") setQuickFilter("mine");
    const f = searchParams.get("focus");
    if (f) setFocusedTaskId(f);
  }, [searchParams]);

  const loadData = useCallback(async () => {
    try {
      const [circlesRes, tasksRes, collabsRes, reqRes, meetingsRes] = await Promise.all([
        fetch("/api/circles", { cache: "no-store" }),
        fetch("/api/tasks", { cache: "no-store" }),
        fetch("/api/collaborations", { cache: "no-store" }),
        fetch("/api/requests", { cache: "no-store" }),
        fetch("/api/meetings", { cache: "no-store" }),
      ]);
      if (circlesRes.ok) {
        const cd = await circlesRes.json();
        setCircles(cd.circles ?? []);
      }
      if (tasksRes.ok) {
        const td = await tasksRes.json();
        setRawTasks(td.tasks ?? []);
      }
      if (collabsRes.ok) {
        const cld = await collabsRes.json();
        setCollaborations(cld.collaborations ?? []);
      }
      if (reqRes.ok) {
        const rd = await reqRes.json();
        setRequests(rd.requests ?? []);
      }
      if (meetingsRes.ok) {
        const md = await meetingsRes.json();
        setMeetings(
          (md.meetings ?? []).map((m: Record<string, unknown>) => ({
            id: String(m.id ?? ""),
            title: String(m.title ?? ""),
            startsAt: String(m.startsAt ?? new Date().toISOString()),
            durationMinutes: Number(m.durationMinutes ?? 60),
            location: String(m.location ?? ""),
            audienceType: m.audienceType === "circle" ? "bit" : "association",
            bitName: (m.bitName as string | null) ?? null,
            bitColor: (m.bitColor as string | null) ?? "#254EDB",
            myStatus: "accepted",
            isMyMeeting: true,
          }))
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
    const onDataChanged = () => void loadData();
    window.addEventListener("bitok:data-changed", onDataChanged);
    return () => window.removeEventListener("bitok:data-changed", onDataChanged);
  }, [loadData]);

  const loadCircleMembers = useCallback(
    async (circleId: string) => {
      if (membersByCircle[circleId]) return;
      const res = await fetch(`/api/circles/${encodeURIComponent(circleId)}`, {
        cache: "no-store",
      }).catch(() => null);
      if (!res?.ok) return;
      const d = await res.json();
      const rawMembers: Array<{ userId: string; fullName: string; leftAt?: string | null }> =
        Array.isArray(d.members) ? d.members : [];
      const active = rawMembers
        .filter((m) => !m.leftAt)
        .map((m) => ({ id: m.userId, fullName: m.fullName }));
      if (d.circle?.ownerId && !active.some((m) => m.id === d.circle.ownerId)) {
        const ownerUser = me?.members.find((u) => u.id === d.circle.ownerId);
        active.unshift({
          id: d.circle.ownerId,
          fullName: ownerUser?.fullName ?? "مسئول رویداد",
        });
      }
      setMembersByCircle((prev) => ({ ...prev, [circleId]: active }));
    },
    [membersByCircle, me?.members]
  );

  // Merge mentoredRoleIds from me.circles (since /api/auth/me exposes mentoredRoleIds per circle)
  const meCircleMap = useMemo(
    () => new Map((me?.circles ?? []).map((c) => [c.id, c])),
    [me?.circles]
  );

  const circleById = useMemo(
    () => new Map(circles.map((c) => [c.id, c])),
    [circles]
  );

  const associationCircle = useMemo(
    () => circles.find((c) => c.kind === "association") ?? null,
    [circles]
  );

  const bitCircles = useMemo(
    () => circles.filter((c) => c.kind === "bit"),
    [circles]
  );

  const termScopedEvents = useMemo(() => {
    const events = circles.filter(
      (c) =>
        (c.kind === "event" || c.kind === "workgroup") && c.permissions.canView
    );
    if (!selectedTermId) return events;
    if (selectedTermId === "legacy") return events.filter((e) => !e.termId);
    return events.filter((e) => e.termId === selectedTermId || !e.termId);
  }, [circles, selectedTermId]);

  const termEventIds = useMemo(
    () => new Set(termScopedEvents.map((e) => e.id)),
    [termScopedEvents]
  );

  const pendingRequestsByTaskId = useMemo(() => {
    const set = new Set<string>();
    for (const r of requests) {
      if (r.status === "pending") set.add(r.taskId);
    }
    return set;
  }, [requests]);

  const collabsByEventId = useMemo(() => {
    const map = new Map<string, V2CollaborationItem[]>();
    for (const col of collaborations) {
      const arr = map.get(col.eventId) ?? [];
      arr.push(col);
      map.set(col.eventId, arr);
    }
    return map;
  }, [collaborations]);

  // Build real bit list for each event: [primaryBit, ...collaboratingBits] without duplicating event name
  const eventBitsMap = useMemo(() => {
    const map = new Map<string, Array<{ id: string; name: string; color: string }>>();
    for (const ev of termScopedEvents) {
      const list: Array<{ id: string; name: string; color: string }> = [];
      const parent = ev.parentId ? circleById.get(ev.parentId) : undefined;
      if (parent) {
        list.push({
          id: parent.id,
          name: parent.title,
          color: parent.kind === "association" ? "#254EDB" : getBitColor(parent.slug),
        });
      }
      for (const col of collabsByEventId.get(ev.id) ?? []) {
        if (!list.some((b) => b.id === col.providingBitId)) {
          const bitC = circleById.get(col.providingBitId);
          list.push({
            id: col.providingBitId,
            name: col.providingBitTitle,
            color: getBitColor(bitC?.slug),
          });
        }
        if (!list.some((b) => b.id === col.requestingBitId)) {
          const bitC = circleById.get(col.requestingBitId);
          list.push({
            id: col.requestingBitId,
            name: col.requestingBitTitle,
            color: getBitColor(bitC?.slug),
          });
        }
      }
      map.set(ev.id, list);
    }
    return map;
  }, [termScopedEvents, circleById, collabsByEventId]);

  // Hydrate v2 tasks cleanly without fake bit/tag duplication
  const { hydratedTasks, rawById, v2MetaById } = useMemo(() => {
    const rawMap = new Map<string, V2RawTask>();
    const metaMap: Record<string, V2TaskTableMeta> = {};
    const list: HydratedTask[] = [];

    for (const rt of rawTasks) {
      if (!termEventIds.has(rt.eventId)) continue;
      rawMap.set(rt.id, rt);
      const ev = circleById.get(rt.eventId);
      const parentCircle = ev?.parentId ? circleById.get(ev.parentId) : undefined;
      const evBits = eventBitsMap.get(rt.eventId) ?? [];
      const primaryBit = parentCircle
        ? {
            id: parentCircle.id,
            name: parentCircle.title,
            color: parentCircle.kind === "association" ? "#254EDB" : getBitColor(parentCircle.slug),
          }
        : evBits[0] ?? { id: rt.eventId, name: ev?.title ?? "بیتوک", color: "#254EDB" };

      const rel = formatRelativeJalali(rt.dueAt);
      const mappedStatus: HydratedTask["status"] =
        rt.status === "paused"
          ? "blocked"
          : rt.status === "unassigned"
            ? "in_progress"
            : rt.status;

      metaMap[rt.id] = {
        status: rt.status,
        label: V2_STATUS_META[rt.status].label,
        pillClass: V2_STATUS_META[rt.status].pillClass,
        hasPendingRequest: pendingRequestsByTaskId.has(rt.id),
        roleTitle: rt.roleTitle ?? null,
        isLocked: ev ? ev.status !== "active" : false,
      };

      list.push({
        id: rt.id,
        associationId: associationCircle?.id ?? "c-assoc",
        termId: ev?.termId ?? selectedTermId ?? "",
        bitId: primaryBit.id,
        bitName: primaryBit.name,
        bitColor: primaryBit.color,
        title: rt.title,
        description: rt.description,
        status: mappedStatus,
        priority: "normal",
        assigneeId: rt.assigneeId,
        assigneeName: rt.assigneeName,
        assigneeAvatarColor: "#254EDB",
        creatorId: rt.createdById,
        creatorName: "سیستم",
        deadline: rt.dueAt,
        relativeDeadline: rel,
        completedAt: rt.completedAt,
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
        createdAt: rt.createdAt,
        updatedAt: rt.updatedAt,
        tags: evBits,
        subtasksTotal: rt.subtasksTotal ?? 0,
        subtasksDone: rt.subtasksDone ?? 0,
        commentsCount: 0,
        dependsOnTaskIds: [],
        dependentTaskIds: [],
      });
    }
    return { hydratedTasks: list, rawById: rawMap, v2MetaById: metaMap };
  }, [
    rawTasks,
    termEventIds,
    circleById,
    eventBitsMap,
    pendingRequestsByTaskId,
    associationCircle?.id,
    selectedTermId,
  ]);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return hydratedTasks.filter((t) => {
      const raw = rawById.get(t.id);
      if (!raw) return false;
      const evBits = eventBitsMap.get(raw.eventId) ?? [];
      if (bitFilter && !evBits.some((b) => b.id === bitFilter)) return false;
      if (tagFilter && raw.eventId !== tagFilter) return false;

      if (quickFilter === "mine" && t.assigneeId !== me?.user.id) return false;
      if (quickFilter === "unassigned" && raw.status !== "unassigned") return false;
      if (quickFilter === "overdue" && (!t.relativeDeadline.isOverdue || raw.status === "completed" || raw.status === "cancelled")) {
        return false;
      }
      if (quickFilter === "pause_requested" && !pendingRequestsByTaskId.has(t.id)) return false;
      if ((quickFilter === "paused" || quickFilter === "blocked") && raw.status !== "paused") {
        return false;
      }
      if (quickFilter === "attention") {
        const isClosed = raw.status === "completed" || raw.status === "cancelled";
        const isAttention =
          !isClosed &&
          (raw.status === "unassigned" ||
            raw.status === "paused" ||
            t.relativeDeadline.isOverdue ||
            pendingRequestsByTaskId.has(t.id));
        if (!isAttention) return false;
      }

      if (
        q &&
        !t.title.toLowerCase().includes(q) &&
        !(t.assigneeName ?? "").toLowerCase().includes(q) &&
        !(raw.eventTitle ?? "").toLowerCase().includes(q) &&
        !t.bitName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [
    hydratedTasks,
    rawById,
    eventBitsMap,
    bitFilter,
    tagFilter,
    quickFilter,
    search,
    me?.user.id,
    pendingRequestsByTaskId,
  ]);

  // 6-Role RBAC helpers
  const canManageTask = useCallback(
    (task: HydratedTask): boolean => {
      const raw = rawById.get(task.id);
      if (!raw) return false;
      const ev = circleById.get(raw.eventId);
      if (!ev || ev.status !== "active") return false;
      if (ev.permissions.canManageCircle) return true;
      const mentoredIds = meCircleMap.get(ev.id)?.mentoredRoleIds ?? [];
      return Boolean(raw.roleId && mentoredIds.includes(raw.roleId));
    },
    [rawById, circleById, meCircleMap]
  );

  const canCompleteTask = useCallback(
    (task: HydratedTask): boolean => {
      const raw = rawById.get(task.id);
      if (!raw || raw.status === "cancelled" || !raw.assigneeId) return false;
      const ev = circleById.get(raw.eventId);
      if (!ev || ev.status !== "active") return false;
      if (canManageTask(task)) return true;
      return raw.assigneeId === me?.user.id;
    },
    [rawById, circleById, canManageTask, me?.user.id]
  );

  const eligibleMembersByTaskId = useMemo(() => {
    const map: Record<string, Array<{ id: string; fullName: string }>> = {};
    for (const t of hydratedTasks) {
      const raw = rawById.get(t.id);
      if (raw && membersByCircle[raw.eventId]) {
        map[t.id] = membersByCircle[raw.eventId];
      }
    }
    return map;
  }, [hydratedTasks, rawById, membersByCircle]);

  const handleToggleComplete = async (task: HydratedTask) => {
    const raw = rawById.get(task.id);
    if (!raw) return;
    if (raw.status === "completed") {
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
      showToast(d.error || "تغییر مسئول مجاز نبود.", "error");
      return;
    }
    showToast("مسئول تسک به‌روزرسانی شد.", "success");
    await loadData();
  };

  const handleKanbanV2Drop = async (task: HydratedTask, targetStatus: string) => {
    const raw = rawById.get(task.id);
    if (!raw || raw.status === targetStatus) return;

    const ev = circleById.get(raw.eventId);
    if (!ev || ev.status !== "active") {
      showToast("رویداد بسته است و تغییر تسک مجاز نیست.", "error");
      return;
    }

    let endpoint = "";
    let body: Record<string, unknown> = {};
    if (targetStatus === "completed") {
      endpoint = `/api/tasks/${encodeURIComponent(task.id)}/complete`;
    } else if (targetStatus === "in_progress" && raw.status === "paused") {
      endpoint = `/api/tasks/${encodeURIComponent(task.id)}/resume`;
    } else if (targetStatus === "cancelled") {
      endpoint = `/api/tasks/${encodeURIComponent(task.id)}/cancel`;
    } else if (targetStatus === "unassigned") {
      endpoint = `/api/tasks/${encodeURIComponent(task.id)}/assign`;
      body = { assigneeId: null };
    } else if (targetStatus === "paused") {
      showToast("برای توقف یا انصراف، از بخش درخواست‌های جزئیات تسک اقدام کنید.", "info");
      setFocusedTaskId(task.id);
      return;
    } else {
      showToast("این انتقال وضعیت در چرخهٔ کار مجاز نیست.", "error");
      return;
    }

    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      showToast(d.error || "تغییر وضعیت ناموفق بود.", "error");
      return;
    }
    showToast("وضعیت تسک به‌روزرسانی شد.", "success");
    await loadData();
  };

  const handleEventLifecycle = async (
    eventId: string,
    action: "complete" | "archive"
  ) => {
    setLifecycleBusyId(eventId);
    try {
      const res = await fetch(
        `/api/circles/${encodeURIComponent(eventId)}/${action}`,
        { method: "POST" }
      );
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(d.error || "تغییر وضعیت رویداد ممکن نشد.", "error");
        return;
      }
      showToast(
        action === "complete" ? "رویداد تکمیل شد." : "رویداد آرشیو شد.",
        "success"
      );
      await loadData();
      await refreshMe();
    } finally {
      setLifecycleBusyId(null);
    }
  };

  // Group tasks strictly by Event/Workgroup (NO standalone tasks per Bitok v1.1)
  const { activeGroups, closedGroups } = useMemo(() => {
    const tasksByEvent = new Map<string, HydratedTask[]>();
    for (const t of filteredTasks) {
      const raw = rawById.get(t.id);
      if (!raw) continue;
      const arr = tasksByEvent.get(raw.eventId) ?? [];
      arr.push(t);
      tasksByEvent.set(raw.eventId, arr);
    }

    const buildGroup = (ev: V2CircleItem) => {
      const evTasks = tasksByEvent.get(ev.id) ?? [];
      const evBits = eventBitsMap.get(ev.id) ?? [];
      const evCollabs = collabsByEventId.get(ev.id) ?? [];
      let completedCount = 0;
      let cancelledCount = 0;
      let attentionCount = 0;

      for (const t of evTasks) {
        const raw = rawById.get(t.id);
        if (!raw) continue;
        if (raw.status === "completed") completedCount += 1;
        else if (raw.status === "cancelled") cancelledCount += 1;
        else if (
          raw.status === "unassigned" ||
          raw.status === "paused" ||
          t.relativeDeadline.isOverdue ||
          pendingRequestsByTaskId.has(t.id)
        ) {
          attentionCount += 1;
        }
      }

      // Progress denominator excludes cancelled tasks (matches Home)
      const effectiveTotal = Math.max(evTasks.length - cancelledCount, 0);
      const progress =
        effectiveTotal === 0 ? 0 : Math.round((completedCount / effectiveTotal) * 100);

      return {
        event: ev,
        tasks: evTasks,
        bits: evBits,
        collaborations: evCollabs,
        completedCount,
        effectiveTotal,
        attentionCount,
        progress,
      };
    };

    const showEmptyEvents = !search.trim() && quickFilter === "all";
    const visibleEvents = termScopedEvents.filter((ev) => {
      if (tagFilter && ev.id !== tagFilter) return false;
      const evBits = eventBitsMap.get(ev.id) ?? [];
      if (bitFilter && !evBits.some((b) => b.id === bitFilter)) return false;
      const count = (tasksByEvent.get(ev.id) ?? []).length;
      return showEmptyEvents || count > 0;
    });

    const active = visibleEvents
      .filter((ev) => ev.status === "active")
      .map(buildGroup);
    const closed = visibleEvents
      .filter((ev) => ev.status !== "active")
      .map(buildGroup);

    return { activeGroups: active, closedGroups: closed };
  }, [
    filteredTasks,
    rawById,
    eventBitsMap,
    collabsByEventId,
    pendingRequestsByTaskId,
    termScopedEvents,
    search,
    quickFilter,
    tagFilter,
    bitFilter,
  ]);

  // Event creation permissions (§8.1): Secretary (assoc + any bit) or Bit Head (their own bit)
  const creatableParents = useMemo(() => {
    const parents: Array<{ id: string; label: string }> = [];
    if (me?.permissions.isSecretary && associationCircle) {
      parents.push({
        id: associationCircle.id,
        label: `انجمن: ${associationCircle.title}`,
      });
    }
    for (const b of bitCircles) {
      if (me?.permissions.isSecretary || b.isDirectOwner) {
        parents.push({ id: b.id, label: `بیت: ${b.title}` });
      }
    }
    return parents;
  }, [me?.permissions.isSecretary, associationCircle, bitCircles]);

  const canCreateEvent = creatableParents.length > 0;

  // Manageable active events for QuickTaskBar & AI Decompose
  const manageableV2Events: V2ManageableEventOption[] = useMemo(() => {
    return termScopedEvents
      .filter((ev) => {
        if (ev.status !== "active") return false;
        const mentoredIds = meCircleMap.get(ev.id)?.mentoredRoleIds ?? [];
        return ev.permissions.canManageCircle || mentoredIds.length > 0;
      })
      .map((ev) => ({
        id: ev.id,
        title: ev.title,
        canManageCircle: ev.permissions.canManageCircle,
        mentoredRoleIds: meCircleMap.get(ev.id)?.mentoredRoleIds ?? [],
      }));
  }, [termScopedEvents, meCircleMap]);

  useEffect(() => {
    if (!eventModalOpen) return;
    if (!newEventParentId && creatableParents.length > 0) {
      setNewEventParentId(creatableParents[0].id);
    }
    if (!newEventOwnerId && me?.user.id) {
      setNewEventOwnerId(me.user.id);
    }
  }, [eventModalOpen, newEventParentId, creatableParents, newEventOwnerId, me?.user.id]);

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEventName.trim() || !newEventParentId || !newEventOwnerId) return;
    setCreatingEvent(true);
    try {
      const res = await fetch("/api/circles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          parentId: newEventParentId,
          kind: newEventKind,
          title: newEventName.trim(),
          description: newEventDesc.trim(),
          ownerId: newEventOwnerId,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.id) {
        showToast(d.error || "ساخت رویداد ناموفق بود.", "error");
        return;
      }

      // Add initial members (owner is automatically added by createCircle)
      const extraMembers = newEventMemberIds.filter((uid) => uid !== newEventOwnerId);
      for (const userId of extraMembers) {
        await fetch(`/api/circles/${encodeURIComponent(d.id)}/members`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId }),
        }).catch(() => {});
      }

      showToast(`رویداد «${newEventName.trim()}» ساخته شد.`, "success");
      setNewEventName("");
      setNewEventDesc("");
      setNewEventMemberIds([]);
      setEventModalOpen(false);
      await loadData();
      await refreshMe();
      setExpandedProjects((prev) => ({ ...prev, [d.id]: true }));
    } finally {
      setCreatingEvent(false);
    }
  };

  const renderEventTasks = (groupTasks: HydratedTask[]) => {
    if (viewMode === "table") {
      return (
        <TaskTable
          tasks={groupTasks}
          v2MetaById={v2MetaById}
          canManageTask={canManageTask}
          canCompleteTask={canCompleteTask}
          eligibleMembersByTaskId={eligibleMembersByTaskId}
          onSelectTask={(id) => setFocusedTaskId(id)}
          onToggleComplete={handleToggleComplete}
          onInlineAssign={handleInlineAssign}
        />
      );
    }

    const v2Columns = (
      ["in_progress", "unassigned", "paused", "completed", "cancelled"] as V2TaskStatus[]
    ).map((st) => ({
      id: st,
      title: V2_STATUS_META[st].label,
      dotColor: V2_STATUS_META[st].dotColor,
      items: groupTasks.filter((t) => rawById.get(t.id)?.status === st),
    }));

    return (
      <KanbanBoard
        tasks={groupTasks}
        v2Columns={v2Columns}
        canDragTaskOverride={(t) => canManageTask(t) || canCompleteTask(t)}
        onDropV2Status={handleKanbanV2Drop}
        onSelectTask={(id) => setFocusedTaskId(id)}
        onDropTransition={async () => {}}
        onQuickComplete={handleToggleComplete}
      />
    );
  };

  const renderEventCard = (pg: ReturnType<typeof Array.prototype.map>[number] & {
    event: V2CircleItem;
    tasks: HydratedTask[];
    bits: Array<{ id: string; name: string; color: string }>;
    collaborations: V2CollaborationItem[];
    completedCount: number;
    effectiveTotal: number;
    attentionCount: number;
    progress: number;
  }) => {
    const isExpanded = Boolean(expandedProjects[pg.event.id] ?? Boolean(tagFilter));
    const isActive = pg.event.status === "active";

    return (
      <div
        key={pg.event.id}
        className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden"
      >
        <button
          type="button"
          onClick={() => {
            const next = !isExpanded;
            setExpandedProjects((prev) => ({ ...prev, [pg.event.id]: next }));
            if (next) void loadCircleMembers(pg.event.id);
          }}
          className="w-full flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-right hover:bg-[var(--bg-hover)]/60 transition-colors cursor-pointer"
        >
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            {isExpanded ? (
              <ChevronDown className="h-4 w-4 text-[var(--ink-muted)] shrink-0" />
            ) : (
              <ChevronLeft className="h-4 w-4 text-[var(--ink-muted)] shrink-0" />
            )}
            <span
              className="h-2.5 w-2.5 rounded-full shrink-0"
              style={{ backgroundColor: pg.bits[0]?.color ?? "#254EDB" }}
            />
            <span className="text-xs font-bold text-[var(--ink-primary)] truncate">
              {pg.event.title}
            </span>
            {pg.event.kind === "workgroup" && (
              <Badge className="bg-[var(--bg-recessed)] text-[var(--ink-muted)] border-[var(--border-hairline)]">
                کارگروه
              </Badge>
            )}
            {!isActive && (
              <Badge
                className={
                  pg.event.status === "completed"
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800"
                    : "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700"
                }
              >
                {pg.event.status === "completed" ? "تکمیل‌شده" : "آرشیوشده"}
              </Badge>
            )}
            <div className="flex flex-wrap items-center gap-1">
              {pg.bits.map((b) => (
                <span
                  key={b.id}
                  className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium"
                  style={{
                    borderColor: `${b.color}44`,
                    backgroundColor: `${b.color}14`,
                  }}
                >
                  {b.name}
                </span>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-3 text-[11px] tabular-nums">
            {pg.attentionCount > 0 && (
              <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                {toPersianDigits(pg.attentionCount)} نیازمند توجه
              </span>
            )}
            <span className="text-[var(--ink-muted)]">
              {toPersianDigits(pg.completedCount)} / {toPersianDigits(pg.effectiveTotal)} تسک ({toPersianDigits(pg.progress)}٪)
            </span>
          </div>
        </button>

        {isExpanded && (
          <div className="border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)]/60 p-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  href={`/events/${pg.event.id}`}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent)] hover:underline"
                >
                  <GitBranch className="h-3.5 w-3.5" />
                  <span>مسیر بحرانی و جزئیات رویداد</span>
                </Link>
                {!isActive && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-[var(--ink-muted)]">
                    <Lock className="h-3 w-3" />
                    رویداد بسته است (امکان تغییر تسک وجود ندارد)
                  </span>
                )}
              </div>

              {pg.event.permissions.canManageCircle && isActive && (
                <div className="flex items-center gap-1.5">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={lifecycleBusyId === pg.event.id}
                    onClick={() => void handleEventLifecycle(pg.event.id, "complete")}
                    className="h-7 text-[11px]"
                  >
                    <CheckCircle2 className="h-3 w-3" />
                    <span>تکمیل رویداد</span>
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={lifecycleBusyId === pg.event.id}
                    onClick={() => void handleEventLifecycle(pg.event.id, "archive")}
                    className="h-7 text-[11px]"
                  >
                    <Archive className="h-3 w-3" />
                    <span>آرشیو</span>
                  </Button>
                </div>
              )}
            </div>

            {pg.collaborations.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-[11px]">
                <Handshake className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" />
                <span className="font-semibold text-[var(--ink-primary)]">همکاری بین‌بیتی:</span>
                {pg.collaborations.map((col) => (
                  <span
                    key={col.id}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-recessed)] px-2 py-0.5 text-[var(--ink-muted)]"
                  >
                    <span>
                      {col.providingBitTitle} ({col.mode === "outsourcing" ? "برون‌سپاری" : "همکاری آموزشی"})
                    </span>
                    {col.representativeName && (
                      <span className="text-[var(--ink-primary)]">
                        · نماینده: {col.representativeName}
                      </span>
                    )}
                  </span>
                ))}
              </div>
            )}

            {pg.tasks.length === 0 ? (
              <p className="text-[11px] text-[var(--ink-muted)] px-1 py-2">
                هنوز تسکی برای این رویداد ثبت نشده است.
              </p>
            ) : (
              renderEventTasks(pg.tasks)
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[var(--ink-primary)]">
            رویدادها و تسک‌ها
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canCreateEvent && (
            <button
              type="button"
              onClick={() => setEventModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 h-9 text-xs font-semibold text-[var(--ink-primary)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors cursor-pointer"
            >
              <CalendarPlus className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>+ رویداد جدید</span>
            </button>
          )}

          {manageableV2Events.length > 0 && (
            <button
              type="button"
              onClick={() => setAiOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 h-9 text-xs font-bold text-white shadow-sm hover:opacity-95 transition-opacity cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" strokeWidth={2} />
              <span>ساخت هوشمند با AI</span>
            </button>
          )}
        </div>
      </div>

      <QuickTaskBar
        tags={[]}
        v2Events={manageableV2Events}
        onCreated={loadData}
      />

      <FilterBar
        search={search}
        onSearchChange={setSearch}
        quickFilter={quickFilter}
        onQuickFilterChange={setQuickFilter}
        bitFilter={bitFilter}
        onBitFilterChange={setBitFilter}
        tagFilter={tagFilter}
        onTagFilterChange={setTagFilter}
        tags={termScopedEvents.map((ev) => ({ id: ev.id, name: ev.title }))}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
      />

      {loading ? (
        <Skeleton className="h-96 rounded-2xl" />
      ) : viewMode === "calendar" ? (
        <JalaliCalendar
          tasks={filteredTasks}
          meetings={meetings}
          onSelectTask={(id) => setFocusedTaskId(id)}
          onSelectMeeting={() => router.push("/meetings")}
        />
      ) : activeGroups.length === 0 && closedGroups.length === 0 ? (
        <EmptyState
          icon={CheckSquare}
          title="رویداد یا تسکی با این فیلتر یافت نشد"
          description="فیلترهای فعال را تغییر دهید یا در محدودهٔ دسترسی خود رویداد و تسک جدید ثبت کنید."
        />
      ) : (
        <div className="space-y-6">
          {activeGroups.length > 0 && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="inline-flex items-center gap-2 text-xs font-bold text-[var(--ink-primary)]">
                  <FolderKanban className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.75} />
                  <span>رویدادها و کارگروه‌های فعال ({toPersianDigits(activeGroups.length)})</span>
                </h2>
                <span className="text-[11px] text-[var(--ink-muted)]">
                  برای مشاهده بورد یا جدول هر رویداد روی آن کلیک کنید
                </span>
              </div>

              <div className="space-y-2.5">
                {activeGroups.map((pg) => renderEventCard(pg))}
              </div>
            </section>
          )}

          {closedGroups.length > 0 && (
            <section className="space-y-2.5">
              <button
                type="button"
                onClick={() => setShowClosedEvents((v) => !v)}
                className="inline-flex items-center gap-2 text-xs font-bold text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
              >
                {showClosedEvents ? (
                  <ChevronDown className="h-4 w-4" />
                ) : (
                  <ChevronLeft className="h-4 w-4" />
                )}
                <span>رویدادهای تکمیل و آرشیوشده ({toPersianDigits(closedGroups.length)})</span>
              </button>

              {showClosedEvents && (
                <div className="space-y-2.5 opacity-90">
                  {closedGroups.map((pg) => renderEventCard(pg))}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      <TaskDetailDrawer
        taskId={focusedTaskId}
        v2Mode
        onClose={() => setFocusedTaskId(null)}
        onChanged={loadData}
        onSelectTask={(id) => setFocusedTaskId(id)}
      />

      <AiDecomposeModal
        open={aiOpen}
        v2Mode
        onClose={() => setAiOpen(false)}
        onCreated={(createdEventId) => {
          if (createdEventId) {
            setExpandedProjects((prev) => ({ ...prev, [createdEventId]: true }));
          }
          void loadData();
        }}
      />

      <Modal
        open={eventModalOpen}
        onClose={() => setEventModalOpen(false)}
        title="ساخت رویداد یا کارگروه جدید"
      >
        <form onSubmit={handleCreateEvent} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-[var(--ink-muted)] mb-1">
                دایره والد (انجمن یا بیت)
              </label>
              <select
                required
                value={newEventParentId}
                onChange={(e) => setNewEventParentId(e.target.value)}
                className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs outline-none focus:border-[var(--accent)]"
              >
                {creatableParents.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--ink-muted)] mb-1">
                نوع دایره
              </label>
              <select
                value={newEventKind}
                onChange={(e) => setNewEventKind(e.target.value as "event" | "workgroup")}
                className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs outline-none focus:border-[var(--accent)]"
              >
                <option value="event">رویداد (Event)</option>
                <option value="workgroup">کارگروه (Workgroup)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--ink-muted)] mb-1">
              عنوان رویداد / کارگروه
            </label>
            <input
              required
              value={newEventName}
              onChange={(e) => setNewEventName(e.target.value)}
              placeholder="مثلاً: مسابقه الگوریتم بهاره"
              className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs outline-none focus:border-[var(--accent)]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--ink-muted)] mb-1">
              مسئول رویداد (Coordinator)
            </label>
            <select
              required
              value={newEventOwnerId}
              onChange={(e) => setNewEventOwnerId(e.target.value)}
              className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs outline-none focus:border-[var(--accent)]"
            >
              {(me?.members ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.fullName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--ink-muted)] mb-1">
              توضیح
            </label>
            <textarea
              rows={2}
              value={newEventDesc}
              onChange={(e) => setNewEventDesc(e.target.value)}
              placeholder="هدف و خروجی مورد انتظار..."
              className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5 text-xs outline-none focus:border-[var(--accent)]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--ink-muted)] mb-1">
              اعضای اولیه ({toPersianDigits(newEventMemberIds.length)} انتخاب‌شده)
            </label>
            <div className="max-h-32 overflow-y-auto rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2 grid grid-cols-2 gap-1.5">
              {(me?.members ?? []).map((m) => {
                const checked = newEventMemberIds.includes(m.id);
                return (
                  <label
                    key={m.id}
                    className="flex items-center gap-2 text-xs text-[var(--ink-primary)] cursor-pointer rounded px-1.5 py-1 hover:bg-[var(--bg-hover)]"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setNewEventMemberIds((prev) =>
                          checked ? prev.filter((id) => id !== m.id) : [...prev, m.id]
                        )
                      }
                    />
                    <span className="truncate">{m.fullName}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setEventModalOpen(false)}
            >
              انصراف
            </Button>
            <Button type="submit" loading={creatingEvent} disabled={!newEventName.trim()}>
              ساخت رویداد
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export default function TasksPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 rounded-2xl" />}>
      <TasksPageInner />
    </Suspense>
  );
}
