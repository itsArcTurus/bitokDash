"use client";

import Link from "next/link";
import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  CheckCircle2,
  CheckSquare,
  PauseCircle,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  XCircle,
} from "lucide-react";
import { useApp } from "@/components/providers/app-context";
import { useToast } from "@/components/ui/toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { JalaliDatePicker } from "@/components/ui/jalali-date-picker";
import { Modal } from "@/components/ui/modal";
import { Skeleton } from "@/components/ui/skeleton";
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
import { formatJalali, formatRelativeJalali, toPersianDigits } from "@/lib/jalali";
import { normalizeTaskForUi } from "@/lib/task-normalize";
import type { HydratedTask } from "@/lib/task-queries";

type StandaloneStatus =
  | "in_progress"
  | "unassigned"
  | "paused"
  | "completed"
  | "cancelled";

interface StandaloneTaskItem {
  id: string;
  bitId: string | null;
  bitTitle: string;
  bitSlug: string | null;
  title: string;
  description: string;
  assigneeId: string | null;
  assigneeName: string | null;
  creatorName: string;
  status: StandaloneStatus;
  dueAt: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  canManage: boolean;
  canComplete: boolean;
  canChangeStatus: boolean;
}

const BIT_COLORS: Record<string, string> = {
  bitchallenge: "#254EDB",
  bitmedia: "#EC4899",
  bitlearn: "#0D9488",
  bitroad: "#D97706",
  bitalk: "#7C3AED",
  zerobit: "#475569",
};

const STATUS_META: Record<
  StandaloneStatus,
  { label: string; dotColor: string; pillClass: string }
> = {
  in_progress: {
    label: "در حال انجام",
    dotColor: "#254EDB",
    pillClass: "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300",
  },
  unassigned: {
    label: "بدون مسئول",
    dotColor: "#E11D48",
    pillClass: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300",
  },
  paused: {
    label: "متوقف",
    dotColor: "#D97706",
    pillClass: "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300",
  },
  completed: {
    label: "تکمیل‌شده",
    dotColor: "#059669",
    pillClass: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300",
  },
  cancelled: {
    label: "لغوشده",
    dotColor: "#64748B",
    pillClass: "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300",
  },
};

function StandaloneTasksInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { me, selectedTermId } = useApp();
  const { showToast } = useToast();

  const [mine,setMine]=useState<Array<{id:string;title:string;eventId:string;eventTitle:string;status:StandaloneStatus}>>([]);
  const [rawTasks, setRawTasks] = useState<StandaloneTaskItem[]>([]);
  const [meetings, setMeetings] = useState<CalendarMeetingItem[]>([]);
  const [bitMembersMap, setBitMembersMap] = useState<
    Record<string, Array<{ id: string; fullName: string }>>
  >({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [search, setSearch] = useState("");
  const [quickFilter, setQuickFilter] = useState<QuickFilterKey>("all");
  const [bitFilter, setBitFilter] = useState("");
  const [viewMode, setViewMode] = useState<TaskViewMode>("table");
  const [focusedTaskId, setFocusedTaskId] = useState<string | null>(null);

  // Quick Create form (Secretary / Bit Head)
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [bitId, setBitId] = useState("");
  const [assigneeId, setAssigneeId] = useState("");
  const [dueAt, setDueAt] = useState<string | null>(null);
  const [showExtras, setShowExtras] = useState(false);

  // Detail modal edit fields
  const [editTitle, setEditTitle] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editDueAt, setEditDueAt] = useState<string | null>(null);

  useEffect(() => {
    const event=searchParams.get("tagId");
    if(event) router.replace("/events/"+encodeURIComponent(event)+"?view=board#event-tasks");
    if (searchParams.get("mine") === "true") setQuickFilter("mine");
    const b = searchParams.get("bitId");
    if (b) setBitFilter(b);
    const f = searchParams.get("focus");
    if (f) setFocusedTaskId(f);
  }, [searchParams,router]);

  const loadData = useCallback(async () => {
    try {
      const [tRes, mRes, mineRes] = await Promise.all([
        fetch("/api/standalone-tasks?termId="+encodeURIComponent(selectedTermId??""), { cache: "no-store" }),
        fetch("/api/meetings?termId="+encodeURIComponent(selectedTermId??""), { cache: "no-store" }),
        fetch("/api/tasks?scope=mine&termId="+encodeURIComponent(selectedTermId??""),{cache:"no-store"}),
      ]);
      setMine(mineRes.ok?(await mineRes.json()).tasks:[]);
      if (tRes.ok) {
        const d = await tRes.json();
        setRawTasks(d.tasks ?? []);
      }
      if (mRes.ok) {
        const md = await mRes.json();
        setMeetings(
          (md.meetings ?? []).map((m: Record<string, unknown>) => ({
            id: String(m.id ?? ""),
            title: String(m.title ?? ""),
            startsAt: String(m.startsAt ?? new Date().toISOString()),
            durationMinutes: Number(m.durationMinutes ?? 60),
            location: String(m.location ?? ""),
            audienceType: m.audienceType === "circle" ? "bit" : "association",
            bitName: null,
            bitColor: "#254EDB",
            myStatus: m.myStatus,
            isMyMeeting: Boolean(m.isMyMeeting),
          }))
        );
      }
    } finally {
      setLoading(false);
    }
  }, [selectedTermId,me?.user.id]);

  useEffect(() => {
    void loadData();
    const onRefresh = () => void loadData();
    window.addEventListener("bitok:data-changed", onRefresh);
    return () => window.removeEventListener("bitok:data-changed", onRefresh);
  }, [loadData]);

  useEffect(() => {
    if (focusedTaskId && rawTasks.some(task => task.id === focusedTaskId && "steps" in task && Array.isArray(task.steps))) {
      router.replace("/bit-work#work-" + encodeURIComponent(focusedTaskId));
    }
  }, [focusedTaskId, rawTasks, router]);

  const isSecretary = Boolean(me?.permissions.isSecretary);
  const manageableBits = useMemo(() => {
    return (me?.bits ?? []).filter(
      (b) => isSecretary || me?.permissions.coordinatedBitIds.includes(b.id)
    );
  }, [me?.bits, isSecretary, me?.permissions.coordinatedBitIds]);

  const canCreate = (isSecretary || manageableBits.length > 0) && (!me?.terms.length || selectedTermId === me.activeTerm?.id);

  useEffect(() => {
    if (!isSecretary && !bitId && manageableBits.length > 0) {
      setBitId(manageableBits[0].id);
    }
  }, [isSecretary, bitId, manageableBits]);

  const loadBitMembers = useCallback(
    async (targetBitId: string) => {
      if (!targetBitId || bitMembersMap[targetBitId]) return;
      const res = await fetch(`/api/circles/${encodeURIComponent(targetBitId)}`, {
        cache: "no-store",
      }).catch(() => null);
      if (!res?.ok) return;
      const d = await res.json();
      const active = ((d.members ?? []) as Array<{ userId: string; fullName: string; leftAt?: string | null }>)
        .filter((m) => !m.leftAt)
        .map((m) => ({ id: m.userId, fullName: m.fullName }));
      if (d.circle?.ownerId && !active.some((m) => m.id === d.circle.ownerId)) {
        const owner = me?.members.find((u) => u.id === d.circle.ownerId);
        active.unshift({
          id: d.circle.ownerId,
          fullName: owner?.fullName ?? "هد بیت",
        });
      }
      setBitMembersMap((prev) => ({ ...prev, [targetBitId]: active }));
    },
    [bitMembersMap, me?.members]
  );

  useEffect(() => {
    if (bitId) void loadBitMembers(bitId);
  }, [bitId, loadBitMembers]);

  useEffect(() => {
    for (const t of rawTasks) {
      if (t.bitId && t.canManage) void loadBitMembers(t.bitId);
    }
  }, [rawTasks, loadBitMembers]);

  const { hydratedTasks, rawById, v2MetaById, eligibleMembersByTaskId } = useMemo(() => {
    const rMap = new Map<string, StandaloneTaskItem>();
    const meta: Record<string, V2TaskTableMeta> = {};
    const eligible: Record<string, Array<{ id: string; fullName: string }>> = {};
    const allMembers = (me?.members ?? []).map((m) => ({ id: m.id, fullName: m.fullName }));

    const list: HydratedTask[] = rawTasks.map((t) => {
      rMap.set(t.id, t);
      const color = BIT_COLORS[(t.bitSlug ?? "").toLowerCase()] ?? "#254EDB";
      meta[t.id] = {
        status: t.status,
        label: STATUS_META[t.status].label,
        pillClass: STATUS_META[t.status].pillClass,
        hasPendingRequest: false,
        roleTitle: null,
        isLocked: false,
      };
      eligible[t.id] = t.bitId ? bitMembersMap[t.bitId] ?? allMembers : allMembers;
      return normalizeTaskForUi({
        ...t,
        bitId: t.bitId ?? "",
        bitName: t.bitTitle,
        bitColor: color,
        tags: [],
      });
    });

    return {
      hydratedTasks: list,
      rawById: rMap,
      v2MetaById: meta,
      eligibleMembersByTaskId: eligible,
    };
  }, [rawTasks, me?.members, bitMembersMap]);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return hydratedTasks.filter((t) => {
      const rt = rawById.get(t.id);
      if (!rt || ("steps" in rt && Array.isArray(rt.steps))) return false;
      if (bitFilter && (rt.bitId ?? "assoc") !== bitFilter) return false;
      if (quickFilter === "mine" && rt.assigneeId !== me?.user.id) return false;
      if (quickFilter === "unassigned" && rt.status !== "unassigned") return false;
      if (
        quickFilter === "overdue" &&
        (!t.relativeDeadline.isOverdue ||
          rt.status === "completed" ||
          rt.status === "cancelled")
      ) {
        return false;
      }
      if ((quickFilter === "paused" || quickFilter === "blocked") && rt.status !== "paused") {
        return false;
      }
      if (quickFilter === "attention") {
        const isClosed = rt.status === "completed" || rt.status === "cancelled";
        if (
          isClosed ||
          (rt.status !== "unassigned" &&
            rt.status !== "paused" &&
            !t.relativeDeadline.isOverdue)
        ) {
          return false;
        }
      }
      if (
        q &&
        !rt.title.toLowerCase().includes(q) &&
        !(rt.assigneeName ?? "").toLowerCase().includes(q) &&
        !rt.bitTitle.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [hydratedTasks, rawById, bitFilter, quickFilter, search, me?.user.id]);

  const focusedTask = focusedTaskId ? rawById.get(focusedTaskId) ?? null : null;

  useEffect(() => {
    if (focusedTask) {
      setEditTitle(focusedTask.title);
      setEditDesc(focusedTask.description);
      setEditDueAt(focusedTask.dueAt);
    }
  }, [focusedTask]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    try {
      const res = await fetch("/api/standalone-tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bitId: bitId || null,
          title: title.trim(),
          description: description.trim(),
          assigneeId: assigneeId || null,
          dueAt,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(d.error || "ثبت تسک تکی ناموفق بود.", "error");
        return;
      }
      setTitle("");
      setDescription("");
      setAssigneeId("");
      setDueAt(null);
      showToast("تسک تکی ثبت شد.", "success");
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  const patchTask = async (
    taskId: string,
    payload: Record<string, unknown>,
    successMsg: string
  ) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/standalone-tasks/${encodeURIComponent(taskId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(d.error || "به‌روزرسانی تسک مجاز نبود.", "error");
        return false;
      }
      showToast(successMsg, "success");
      await loadData();
      return true;
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/standalone-tasks/${encodeURIComponent(taskId)}`, {
        method: "DELETE",
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(d.error || "حذف تسک مجاز نبود.", "error");
        return;
      }
      setFocusedTaskId(null);
      showToast("تسک تکی حذف شد.", "info");
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  const handleKanbanDrop = async (task: HydratedTask, targetStatus: string) => {
    const rt = rawById.get(task.id);
    if (!rt || rt.status === targetStatus) return;
    if (targetStatus === "completed") {
      await patchTask(rt.id, { action: "complete" }, "تسک تکمیل شد.");
    } else if (targetStatus === "paused") {
      await patchTask(rt.id, { action: "pause" }, "تسک متوقف شد.");
    } else if (targetStatus === "in_progress" && rt.status === "paused") {
      await patchTask(rt.id, { action: "resume" }, "تسک از سر گرفته شد.");
    } else if (targetStatus === "cancelled") {
      await patchTask(rt.id, { action: "cancel" }, "تسک لغو شد.");
    } else if (targetStatus === "unassigned") {
      await patchTask(rt.id, { action: "assign", assigneeId: null }, "مسئول تسک برداشته شد.");
    } else {
      showToast("این تغییر وضعیت مجاز نیست.", "error");
    }
  };

  const createMemberOptions = bitId
    ? bitMembersMap[bitId] ?? []
    : (me?.members ?? []).map((m) => ({ id: m.id, fullName: m.fullName }));

  const v2Columns = (
    ["in_progress", "unassigned", "paused", "completed", "cancelled"] as StandaloneStatus[]
  ).map((st) => ({
    id: st,
    title: STATUS_META[st].label,
    dotColor: STATUS_META[st].dotColor,
    items: filteredTasks.filter((t) => rawById.get(t.id)?.status === st),
  }));

  return (
    <div className="space-y-4">
      <Link href="/bit-work" className="inline-block rounded-xl border border-[var(--border-hairline)] px-3 py-2 text-sm font-semibold">کارهای بیت</Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[var(--ink-primary)]">
            فهرست تسک‌ها
          </h1>
          <p className="text-xs text-[var(--ink-muted)] mt-0.5">
            تسک‌های تکی خارج از رویدادها همراه با مسئول، وضعیت اجرا و مهلت انجام
          </p>
        </div>
        <span className="text-xs text-[var(--ink-muted)] tabular-nums">
          {toPersianDigits(filteredTasks.length)} تسک تکی
        </span>
      </div>

      {canCreate && (
        <form
          onSubmit={handleCreate}
          className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5 space-y-2"
        >
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="+ تسک تکی جدید: عنوان را بنویسید و Enter بزنید..."
              className="h-9 flex-1 min-w-[200px] rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] px-3 text-xs outline-none focus:border-[var(--accent)]"
            />
            <select
              aria-label="محدوده تسک"
              value={bitId}
              onChange={(e) => {
                setBitId(e.target.value);
                setAssigneeId("");
              }}
              className="h-9 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs outline-none"
            >
              {isSecretary && <option value="">انجمن (عمومی)</option>}
              {manageableBits.map((b) => (
                <option key={b.id} value={b.id}>
                  بیت: {b.name}
                </option>
              ))}
            </select>
            <select
              aria-label="مسئول"
              value={assigneeId}
              onChange={(e) => setAssigneeId(e.target.value)}
              className="h-9 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs outline-none"
            >
              <option value="">مسئول: بدون مسئول</option>
              {createMemberOptions.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.fullName}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setShowExtras((v) => !v)}
              className={`inline-flex items-center gap-1.5 h-9 rounded-lg border px-2.5 text-xs cursor-pointer ${
                showExtras || dueAt || description
                  ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-medium"
                  : "border-[var(--border-hairline)] text-[var(--ink-muted)]"
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>جزئیات</span>
            </button>
            <Button type="submit" size="sm" loading={busy} disabled={!title.trim()}>
              <Plus className="h-3.5 w-3.5" />
              <span>ثبت تسک</span>
            </Button>
          </div>
          {showExtras && (
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border-hairline)]">
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="توضیح تسک (اختیاری)..."
                className="h-8 flex-1 min-w-[200px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs outline-none"
              />
              <JalaliDatePicker value={dueAt} onChange={setDueAt} compact />
            </div>
          )}
        </form>
      )}

      <FilterBar
        search={search}
        onSearchChange={setSearch}
        quickFilter={quickFilter}
        onQuickFilterChange={setQuickFilter}
        bitFilter={bitFilter}
        onBitFilterChange={setBitFilter}
        tagFilter=""
        onTagFilterChange={() => {}}
        tags={[]}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
      />

      {!loading && quickFilter==="mine" && mine.length>0 && (
        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 text-xs">
          <h2 className="mb-2 font-bold">تسک‌های من در رویدادها</h2>
          {mine.filter(t=> (!bitFilter || me?.circles.find(c=>c.id===t.eventId)?.parentId===bitFilter) &&
            (t.title+" "+t.eventTitle).toLowerCase().includes(search.trim().toLowerCase())).map(t=>
            <button type="button" className="flex w-full items-center justify-between gap-2 border-t border-[var(--border-hairline)] py-3 text-right hover:text-[var(--accent)]" key={t.id}
              onClick={()=>router.push("/events/"+encodeURIComponent(t.eventId)+"?task="+encodeURIComponent(t.id))}>
              <span>{t.title} · {t.eventTitle}</span><span className="shrink-0">{STATUS_META[t.status].label}</span>
            </button>)}
        </section>)}
      {loading ? (
        <Skeleton className="h-80 rounded-2xl" />
      ) : viewMode === "calendar" ? (
        <JalaliCalendar
          tasks={filteredTasks}
          meetings={meetings}
          onSelectTask={(id) => setFocusedTaskId(id)}
          onSelectMeeting={() => router.push("/meetings")}
        />
      ) : filteredTasks.length === 0 && quickFilter==="mine" && mine.length ? null : filteredTasks.length === 0 ? (
        <EmptyState
          icon={CheckSquare}
          title="تسک تکی در این نما یافت نشد"
          description={
            canCreate
              ? "از کادر بالای صفحه یک تسک تکی بسازید یا فیلترها را تغییر دهید."
              : "در حال حاضر تسک تکی به شما واگذار نشده است."
          }
        />
      ) : viewMode === "kanban" ? (
        <KanbanBoard
          tasks={filteredTasks}
          v2Columns={v2Columns}
          canDragTaskOverride={(t) => {
            const rt = rawById.get(t.id);
            return Boolean(rt && (rt.canManage || rt.canChangeStatus));
          }}
          onDropV2Status={handleKanbanDrop}
          onSelectTask={(id) => setFocusedTaskId(id)}
          onDropTransition={async () => {}}
          onQuickComplete={async (t) => {
            await patchTask(t.id, { action: "complete" }, "تسک تکمیل شد.");
          }}
        />
      ) : (
        <TaskTable
          tasks={filteredTasks}
          v2MetaById={v2MetaById}
          canManageTask={(t) => Boolean(rawById.get(t.id)?.canManage)}
          canCompleteTask={(t) => Boolean(rawById.get(t.id)?.canComplete)}
          eligibleMembersByTaskId={eligibleMembersByTaskId}
          onSelectTask={(id) => setFocusedTaskId(id)}
          onToggleComplete={async (t) => {
            const rt = rawById.get(t.id);
            if (!rt) return;
            if (rt.status === "completed") {
              showToast("این تسک قبلاً تکمیل شده است.", "info");
              return;
            }
            await patchTask(t.id, { action: "complete" }, "تسک تکمیل شد.");
          }}
          onInlineAssign={async (taskId, newAssignee) => {
            await patchTask(
              taskId,
              { action: "assign", assigneeId: newAssignee },
              "مسئول تسک تغییر کرد."
            );
          }}
        />
      )}

      {/* Standalone Task Detail Modal */}
      <Modal
        open={Boolean(focusedTask)}
        onClose={() => setFocusedTaskId(null)}
        title={focusedTask?.title ?? "جزئیات تسک تکی"}
        maxWidthClass="max-w-lg"
      >
        {focusedTask && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <Badge className={STATUS_META[focusedTask.status].pillClass}>
                {STATUS_META[focusedTask.status].label}
              </Badge>
              <Badge className="bg-[var(--bg-recessed)] text-[var(--ink-muted)] border-[var(--border-hairline)]">
                محدوده: {focusedTask.bitTitle}
              </Badge>
              <span className="text-[11px] text-[var(--ink-muted)]">
                مسئول: {focusedTask.assigneeName ?? "بدون مسئول"}
              </span>
              {focusedTask.dueAt && (
                <span className="text-[11px] text-[var(--ink-muted)] tabular-nums">
                  · موعد: {formatJalali(focusedTask.dueAt)} ({formatRelativeJalali(focusedTask.dueAt).label})
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {focusedTask.canComplete && focusedTask.status !== "completed" && (
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() =>
                    void patchTask(focusedTask.id, { action: "complete" }, "تسک تکمیل شد.")
                  }
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>تکمیل</span>
                </Button>
              )}
              {focusedTask.canChangeStatus &&
                (focusedTask.status === "in_progress") && (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    onClick={() =>
                      void patchTask(focusedTask.id, { action: "pause" }, "تسک متوقف شد.")
                    }
                  >
                    <PauseCircle className="h-3.5 w-3.5" />
                    <span>توقف</span>
                  </Button>
                )}
              {focusedTask.canChangeStatus && focusedTask.status === "paused" && (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() =>
                    void patchTask(focusedTask.id, { action: "resume" }, "تسک از سر گرفته شد.")
                  }
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>ازسرگیری</span>
                </Button>
              )}
              {focusedTask.canManage &&
                focusedTask.status !== "completed" &&
                focusedTask.status !== "cancelled" &&
                focusedTask.status !== "unassigned" && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      void patchTask(focusedTask.id, { action: "cancel" }, "تسک لغو شد.")
                    }
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    <span>لغو</span>
                  </Button>
                )}
              {focusedTask.canManage && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void handleDeleteTask(focusedTask.id)}
                  className="text-rose-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>حذف</span>
                </Button>
              )}
            </div>

            {focusedTask.canManage ? (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await patchTask(
                    focusedTask.id,
                    {
                      action: "edit",
                      title: editTitle.trim(),
                      description: editDesc.trim(),
                      dueAt: editDueAt,
                    },
                    "تغییرات ذخیره شد."
                  );
                }}
                className="space-y-3 border-t border-[var(--border-hairline)] pt-3"
              >
                <div>
                  <label className="block text-[11px] text-[var(--ink-muted)] mb-1">
                    عنوان تسک
                  </label>
                  <input
                    required
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="h-8 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--ink-muted)] mb-1">
                    توضیح
                  </label>
                  <textarea
                    rows={2}
                    value={editDesc}
                    onChange={(e) => setEditDesc(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2 text-xs outline-none"
                  />
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] text-[var(--ink-muted)] mb-1">
                      مسئول
                    </label>
                    <select
                      value={focusedTask.assigneeId ?? ""}
                      onChange={(e) =>
                        void patchTask(
                          focusedTask.id,
                          { action: "assign", assigneeId: e.target.value || null },
                          "مسئول تغییر کرد."
                        )
                      }
                      className="h-8 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-xs outline-none"
                    >
                      <option value="">بدون مسئول</option>
                      {(eligibleMembersByTaskId[focusedTask.id] ?? []).map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.fullName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--ink-muted)] mb-1">
                      موعد
                    </label>
                    <JalaliDatePicker value={editDueAt} onChange={setEditDueAt} compact />
                  </div>
                </div>
                <div className="flex justify-end">
                  <Button type="submit" size="sm" disabled={busy || !editTitle.trim()}>
                    ذخیره ویرایش
                  </Button>
                </div>
              </form>
            ) : (
              focusedTask.description && (
                <p className="rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-3 text-[var(--ink-muted)]">
                  {focusedTask.description}
                </p>
              )
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

export default function TasksPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 rounded-2xl" />}>
      <StandaloneTasksInner />
    </Suspense>
  );
}
