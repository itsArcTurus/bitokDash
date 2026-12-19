"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  CalendarPlus,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  FolderKanban,
  GitBranch,
  Sparkles,
} from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { JalaliDatePicker } from "@/components/ui/jalali-date-picker";
import { formatRelativeJalali, toPersianDigits } from "@/lib/jalali";
import { useApp } from "@/components/providers/app-context";
import { useToast } from "@/components/ui/toast";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { QuickTaskBar } from "@/components/tasks/quick-task-bar";
import {
  FilterBar,
  type QuickFilterKey,
  type TaskViewMode,
} from "@/components/tasks/filter-bar";
import { TaskTable } from "@/components/tasks/task-table";
import { KanbanBoard } from "@/components/tasks/kanban-board";
import {
  JalaliCalendar,
  type CalendarMeetingItem,
} from "@/components/tasks/jalali-calendar";
import { TaskDetailDrawer } from "@/components/tasks/task-detail-drawer";
import {
  TransitionReasonModal,
  statusNeedsReasonModal,
  type TransitionModalSubmit,
} from "@/components/tasks/transition-reason-modal";
import { AiDecomposeModal } from "@/components/tasks/ai-decompose-modal";
import type { TaskStatus } from "@/lib/constants";
import type { HydratedTask } from "@/lib/task-queries";

function TasksWorkspaceInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { me, selectedTermId } = useApp();
  const { showToast } = useToast();

  const [tasks, setTasks] = useState<HydratedTask[]>([]);
  const [meetings, setMeetings] = useState<CalendarMeetingItem[]>([]);
  const [tags, setTags] = useState<
    Array<{ id: string; name: string; color?: string; bitId?: string | null }>
  >([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [quickFilter, setQuickFilter] = useState<QuickFilterKey>(
    searchParams.get("mine") === "true" ? "mine" : "all"
  );
  const [bitFilter, setBitFilter] = useState(searchParams.get("bitId") || "");
  const [tagFilter, setTagFilter] = useState(searchParams.get("tagId") || "");
  const [viewMode, setViewMode] = useState<TaskViewMode>("kanban");

  const [focusedTaskId, setFocusedTaskId] = useState<string | null>(
    searchParams.get("focus")
  );
  const [aiOpen, setAiOpen] = useState(false);
  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [newEventName, setNewEventName] = useState("");
  const [newEventBitId, setNewEventBitId] = useState("");
  const [newEventDate, setNewEventDate] = useState<string | null>(null);
  const [newEventDesc, setNewEventDesc] = useState("");
  const [newEventColor, setNewEventColor] = useState("#254EDB");
  const [creatingEvent, setCreatingEvent] = useState(false);
  const [expandedProjects, setExpandedProjects] = useState<Record<string, boolean>>({});

  const [pendingTransition, setPendingTransition] = useState<{
    task: HydratedTask;
    targetStatus: "blocked" | "pause_requested" | "cancelled";
  } | null>(null);

  useEffect(() => {
    if (searchParams.get("mine") === "true") setQuickFilter("mine");
    const f = searchParams.get("focus");
    if (f) setFocusedTaskId(f);
  }, [searchParams]);

  const loadData = useCallback(async () => {
    if (!selectedTermId) return;
    try {
      const [tasksRes, tagsRes, meetingsRes] = await Promise.all([
        fetch(`/api/tasks?termId=${encodeURIComponent(selectedTermId)}`, {
          cache: "no-store",
        }),
        fetch(`/api/tags?termId=${encodeURIComponent(selectedTermId)}`, {
          cache: "no-store",
        }),
        fetch(`/api/meetings?termId=${encodeURIComponent(selectedTermId)}`, {
          cache: "no-store",
        }),
      ]);
      if (tasksRes.ok) {
        const d = await tasksRes.json();
        const normalized: HydratedTask[] = (d.tasks ?? []).map(
          (t: Record<string, unknown>) => {
            const deadline = (t.deadline as string | null) ?? (t.dueAt as string | null) ?? null;
            const rawStatus = String(t.status ?? "in_progress");
            const mappedStatus: HydratedTask["status"] =
              rawStatus === "paused"
                ? "blocked"
                : rawStatus === "unassigned"
                  ? "in_progress"
                  : (rawStatus as HydratedTask["status"]);
            const eventId = t.eventId as string | undefined;
            const eventTitle = t.eventTitle as string | undefined;
            return {
              id: String(t.id ?? ""),
              associationId: String(t.associationId ?? "c-assoc"),
              termId: String(t.termId ?? selectedTermId),
              bitId: String(t.bitId ?? eventId ?? "c-bitchallenge"),
              bitName: String(t.bitName ?? eventTitle ?? "بیتوک"),
              bitColor: String(t.bitColor ?? "#254EDB"),
              title: String(t.title ?? ""),
              description: String(t.description ?? ""),
              status: mappedStatus,
              priority: (t.priority as HydratedTask["priority"]) ?? "normal",
              assigneeId: (t.assigneeId as string | null) ?? null,
              assigneeName: (t.assigneeName as string | null) ?? null,
              assigneeAvatarColor: (t.assigneeAvatarColor as string | null) ?? "#254EDB",
              creatorId: String(t.creatorId ?? t.createdById ?? ""),
              creatorName: String(t.creatorName ?? "سیستم"),
              deadline,
              relativeDeadline:
                (t.relativeDeadline as HydratedTask["relativeDeadline"]) ??
                formatRelativeJalali(deadline),
              completedAt: (t.completedAt as string | null) ?? null,
              blockedByTaskId: (t.blockedByTaskId as string | null) ?? null,
              blockedByTaskTitle: (t.blockedByTaskTitle as string | null) ?? null,
              blockedByTaskStatus: (t.blockedByTaskStatus as string | null) ?? null,
              blockingCleared: Boolean(t.blockingCleared ?? true),
              blockingDependentsCount: Number(t.blockingDependentsCount ?? 0),
              blockCategory: (t.blockCategory as string | null) ?? null,
              blockReason: (t.blockReason as string | null) ?? null,
              pauseCategory: (t.pauseCategory as string | null) ?? null,
              pauseReason: (t.pauseReason as string | null) ?? null,
              cancelCategory: (t.cancelCategory as string | null) ?? null,
              cancelReason: (t.cancelReason as string | null) ?? null,
              position: Number(t.position ?? 0),
              deletedAt: (t.deletedAt as string | null) ?? null,
              createdAt: String(t.createdAt ?? new Date().toISOString()),
              updatedAt: String(t.updatedAt ?? new Date().toISOString()),
              tags: Array.isArray(t.tags)
                ? (t.tags as HydratedTask["tags"])
                : eventId && eventTitle
                  ? [{ id: eventId, name: eventTitle, color: "#254EDB" }]
                  : [],
              subtasksTotal: Number(t.subtasksTotal ?? 0),
              subtasksDone: Number(t.subtasksDone ?? 0),
              commentsCount: Number(t.commentsCount ?? 0),
              dependsOnTaskIds: Array.isArray(t.dependsOnTaskIds)
                ? (t.dependsOnTaskIds as string[])
                : [],
              dependentTaskIds: Array.isArray(t.dependentTaskIds)
                ? (t.dependentTaskIds as string[])
                : [],
            };
          }
        );
        setTasks(normalized);
      }
      if (tagsRes.ok) {
        const td = await tagsRes.json();
        setTags(td.tags ?? []);
      }
      if (meetingsRes.ok) {
        const md = await meetingsRes.json();
        setMeetings(md.meetings ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [selectedTermId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const onDataChanged = () => loadData();
    window.addEventListener("bitok:data-changed", onDataChanged);
    return () => window.removeEventListener("bitok:data-changed", onDataChanged);
  }, [loadData]);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((t) => {
      if (bitFilter && t.bitId !== bitFilter) return false;
      if (tagFilter && !t.tags.some((tg) => tg.id === tagFilter)) return false;
      if (quickFilter === "mine" && t.assigneeId !== me?.user.id) return false;
      if (quickFilter === "unassigned" && t.assigneeId !== null) return false;
      if (quickFilter === "overdue" && !t.relativeDeadline.isOverdue) return false;
      if (quickFilter === "pause_requested" && t.status !== "pause_requested")
        return false;
      if (quickFilter === "blocked" && t.status !== "blocked") return false;
      if (
        q &&
        !t.title.toLowerCase().includes(q) &&
        !(t.assigneeName ?? "").toLowerCase().includes(q) &&
        !t.bitName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [tasks, bitFilter, tagFilter, quickFilter, search, me?.user.id]);

  const handleToggleComplete = async (task: HydratedTask) => {
    const nextStatus: TaskStatus =
      task.status === "completed" ? "in_progress" : "completed";
    // Optimistic update
    setTasks((prev) =>
      prev.map((t) => (t.id === task.id ? { ...t, status: nextStatus } : t))
    );
    const res = await fetch(`/api/tasks/${task.id}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (!res.ok) {
      const d = await res.json();
      showToast(d.error || "خطا در تغییر وضعیت.", "error");
      await loadData();
      return;
    }
    showToast(
      nextStatus === "completed" ? "تسک تکمیل شد." : "تسک به در حال انجام برگشت.",
      "success"
    );
    await loadData();
  };

  const handleInlineAssign = async (
    taskId: string,
    assigneeId: string | null
  ) => {
    const member = me?.members.find((m) => m.id === assigneeId);
    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId
          ? {
              ...t,
              assigneeId,
              assigneeName: member?.fullName ?? null,
              assigneeAvatarColor: member?.avatarColor ?? null,
            }
          : t
      )
    );
    const res = await fetch(`/api/tasks/${taskId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ assigneeId }),
    });
    if (!res.ok) {
      const d = await res.json();
      showToast(d.error || "تغییر مسئول ناموفق بود.", "error");
      await loadData();
      return;
    }
    showToast("مسئول تسک به‌روزرسانی شد.", "success");
    await loadData();
  };

  const handleKanbanDrop = async (
    task: HydratedTask,
    targetStatus: TaskStatus
  ) => {
    if (statusNeedsReasonModal(targetStatus)) {
      setPendingTransition({ task, targetStatus });
      return;
    }

    setTasks((prev) =>
      prev.map((t) => (t.id === task.id ? { ...t, status: targetStatus } : t))
    );
    const res = await fetch(`/api/tasks/${task.id}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: targetStatus }),
    });
    if (!res.ok) {
      const d = await res.json();
      showToast(d.error || "تغییر وضعیت مجاز نبود.", "error");
      await loadData();
      return;
    }
    await loadData();
  };

  const confirmReasonModal = async (payload: TransitionModalSubmit) => {
    if (!pendingTransition) return;
    const res = await fetch(`/api/tasks/${pendingTransition.task.id}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || "خطا در ثبت وضعیت.");
    showToast("وضعیت و علت با موفقیت ثبت شد.", "success");
    await loadData();
  };

  const { projectGroups, standaloneTasks } = useMemo(() => {
    const groupsMap = new Map<
      string,
      {
        tag: { id: string; name: string; color: string };
        tasks: HydratedTask[];
        bits: Array<{ id: string; name: string; color: string }>;
        completedCount: number;
        unassignedCount: number;
      }
    >();
    const standalone: HydratedTask[] = [];

    for (const t of filteredTasks) {
      if (t.tags.length === 0) {
        standalone.push(t);
        continue;
      }
      for (const tg of t.tags) {
        let entry = groupsMap.get(tg.id);
        if (!entry) {
          entry = {
            tag: tg,
            tasks: [],
            bits: [],
            completedCount: 0,
            unassignedCount: 0,
          };
          groupsMap.set(tg.id, entry);
        }
        entry.tasks.push(t);
        if (t.status === "completed") entry.completedCount += 1;
        if (!t.assigneeId && t.status !== "completed" && t.status !== "cancelled") {
          entry.unassignedCount += 1;
        }
        if (!entry.bits.some((b) => b.id === t.bitId)) {
          entry.bits.push({ id: t.bitId, name: t.bitName, color: t.bitColor });
        }
      }
    }
    // Include manually created events (even with 0 tasks) when viewing all tasks without narrow filters
    if (!search.trim() && !bitFilter && quickFilter === "all") {
      for (const tg of tags) {
        if (!groupsMap.has(tg.id)) {
          groupsMap.set(tg.id, {
            tag: { id: tg.id, name: tg.name, color: tg.color ?? "#254EDB" },
            tasks: [],
            bits: [],
            completedCount: 0,
            unassignedCount: 0,
          });
        }
      }
    }

    return {
      projectGroups: Array.from(groupsMap.values()),
      standaloneTasks: standalone,
    };
  }, [filteredTasks, tags, search, bitFilter, quickFilter]);

  const canCreateAny =
    Boolean(me?.permissions.isSecretary) ||
    (me?.permissions.coordinatedBitIds.length ?? 0) > 0;

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEventName.trim()) return;
    setCreatingEvent(true);
    try {
      const targetBitId =
        newEventBitId ||
        (!me?.permissions.isSecretary ? me?.permissions.coordinatedBitIds[0] ?? null : null);
      const res = await fetch("/api/tags", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newEventName.trim(),
          bitId: targetBitId,
          description: newEventDesc.trim(),
          color: newEventColor,
          targetDate: newEventDate,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        showToast(d.error || "ساخت رویداد ناموفق بود.", "error");
        return;
      }
      showToast(`رویداد «${newEventName.trim()}» ساخته شد.`, "success");
      setNewEventName("");
      setNewEventDesc("");
      setNewEventDate(null);
      setEventModalOpen(false);
      await loadData();
      if (d.id) {
        setExpandedProjects((prev) => ({ ...prev, [d.id]: true }));
      }
    } finally {
      setCreatingEvent(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[var(--ink-primary)]">
            رویدادها و تسک‌ها
          </h1>
        </div>

        {canCreateAny && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setEventModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 h-9 text-xs font-semibold text-[var(--ink-primary)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors cursor-pointer"
            >
              <CalendarPlus className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>+ رویداد جدید</span>
            </button>

            <button
              type="button"
              onClick={() => setAiOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 h-9 text-xs font-bold text-white shadow-sm hover:opacity-95 transition-opacity cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" strokeWidth={2} />
              <span>ساخت هوشمند با AI</span>
            </button>
          </div>
        )}
      </div>

      <QuickTaskBar tags={tags} onCreated={loadData} />

      <FilterBar
        search={search}
        onSearchChange={setSearch}
        quickFilter={quickFilter}
        onQuickFilterChange={setQuickFilter}
        bitFilter={bitFilter}
        onBitFilterChange={setBitFilter}
        tagFilter={tagFilter}
        onTagFilterChange={setTagFilter}
        tags={tags}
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
      ) : filteredTasks.length === 0 && projectGroups.length === 0 ? (
        <EmptyState
          icon={CheckSquare}
          title="تسکی با این فیلتر یافت نشد"
          description="فیلترهای فعال را تغییر دهید یا از نوار بالای صفحه تسک جدید بسازید."
        />
      ) : (
        <div className="space-y-6">
          {/* Collapsible Projects & Events Section */}
          {!tagFilter && projectGroups.length > 0 && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="inline-flex items-center gap-2 text-xs font-bold text-[var(--ink-primary)]">
                  <FolderKanban className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.75} />
                  <span>پروژه‌ها و رویدادها ({toPersianDigits(projectGroups.length)})</span>
                </h2>
                <span className="text-[11px] text-[var(--ink-muted)]">
                  برای مشاهده تسک‌های هر پروژه روی آن کلیک کنید
                </span>
              </div>

              <div className="space-y-2">
                {projectGroups.map((pg) => {
                  const isExpanded = Boolean(expandedProjects[pg.tag.id]);
                  const progress =
                    pg.tasks.length === 0
                      ? 0
                      : Math.round((pg.completedCount / pg.tasks.length) * 100);

                  return (
                    <div
                      key={pg.tag.id}
                      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedProjects((prev) => ({
                            ...prev,
                            [pg.tag.id]: !isExpanded,
                          }))
                        }
                        className="w-full flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-right hover:bg-[var(--bg-hover)]/60 transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {isExpanded ? (
                            <ChevronDown className="h-4 w-4 text-[var(--ink-muted)] shrink-0" />
                          ) : (
                            <ChevronLeft className="h-4 w-4 text-[var(--ink-muted)] shrink-0" />
                          )}
                          <span
                            className="h-2.5 w-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: pg.tag.color }}
                          />
                          <span className="text-xs font-bold text-[var(--ink-primary)] truncate">
                            {pg.tag.name}
                          </span>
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
                          {pg.unassignedCount > 0 && (
                            <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                              {toPersianDigits(pg.unassignedCount)} نیازمند توجه
                            </span>
                          )}
                          <span className="text-[var(--ink-muted)]">
                            {toPersianDigits(pg.completedCount)} / {toPersianDigits(pg.tasks.length)} تسک ({toPersianDigits(progress)}٪)
                          </span>
                        </div>
                      </button>

                      {isExpanded && (
                        <div className="border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)]/60 p-3 space-y-2.5">
                          <div className="flex items-center justify-between px-1">
                            <Link
                              href={`/events/${pg.tag.id}`}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent)] hover:underline"
                            >
                              <GitBranch className="h-3.5 w-3.5" />
                              <span>مسیر بحرانی و جزئیات رویداد</span>
                            </Link>
                            {pg.tasks.length === 0 && (
                              <span className="text-[11px] text-[var(--ink-muted)]">
                                هنوز تسکی برای این رویداد ثبت نشده است.
                              </span>
                            )}
                          </div>
                          {pg.tasks.length > 0 && (
                            <TaskTable
                              tasks={pg.tasks}
                              onSelectTask={(id) => setFocusedTaskId(id)}
                              onToggleComplete={handleToggleComplete}
                              onInlineAssign={handleInlineAssign}
                            />
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Standalone / Filtered Tasks */}
          <section className="space-y-2.5">
            {!tagFilter && projectGroups.length > 0 && (
              <h2 className="text-xs font-bold text-[var(--ink-primary)]">
                تسک‌های عادی / تکی ({toPersianDigits(standaloneTasks.length)})
              </h2>
            )}
            {(tagFilter ? filteredTasks : standaloneTasks).length === 0 ? (
              !tagFilter && projectGroups.length > 0 ? (
                <p className="text-xs text-[var(--ink-muted)] py-4">
                  همه تسک‌های این فیلتر در بخش پروژه‌ها و رویدادها قرار دارند.
                </p>
              ) : null
            ) : viewMode === "table" ? (
              <TaskTable
                tasks={tagFilter ? filteredTasks : standaloneTasks}
                onSelectTask={(id) => setFocusedTaskId(id)}
                onToggleComplete={handleToggleComplete}
                onInlineAssign={handleInlineAssign}
              />
            ) : (
              <KanbanBoard
                tasks={tagFilter ? filteredTasks : standaloneTasks}
                onSelectTask={(id) => setFocusedTaskId(id)}
                onDropTransition={handleKanbanDrop}
                onQuickComplete={handleToggleComplete}
              />
            )}
          </section>
        </div>
      )}

      <TaskDetailDrawer
        taskId={focusedTaskId}
        allTasks={tasks}
        onClose={() => setFocusedTaskId(null)}
        onChanged={loadData}
        onSelectTask={(id) => setFocusedTaskId(id)}
      />

      <TransitionReasonModal
        open={Boolean(pendingTransition)}
        targetStatus={pendingTransition?.targetStatus ?? null}
        task={pendingTransition?.task ?? null}
        candidateBlockers={tasks}
        onClose={() => setPendingTransition(null)}
        onConfirm={confirmReasonModal}
      />

      <AiDecomposeModal
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        onCreated={(createdTagId) => {
          if (createdTagId) setTagFilter(createdTagId);
          loadData();
        }}
      />

      <Modal
        open={eventModalOpen}
        onClose={() => setEventModalOpen(false)}
        title="ساخت رویداد / پروژه جدید"
      >
        <form onSubmit={handleCreateEvent} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">نام رویداد</label>
            <input
              required
              minLength={2}
              value={newEventName}
              onChange={(e) => setNewEventName(e.target.value)}
              placeholder="مثلاً: کارگاه پایتون مقدماتی یا مسابقه پاییزه"
              className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">محدوده بیت</label>
            <select
              value={newEventBitId}
              onChange={(e) => setNewEventBitId(e.target.value)}
              className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs"
            >
              {me?.permissions.isSecretary && (
                <option value="">مشترک در سطح کل انجمن</option>
              )}
              {(me?.bits ?? [])
                .filter(
                  (b) =>
                    me?.permissions.isSecretary ||
                    me?.permissions.coordinatedBitIds.includes(b.id)
                )
                .map((b) => (
                  <option key={b.id} value={b.id}>
                    اختصاصی بیت {b.name}
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">تاریخ هدف (اختیاری)</label>
            <JalaliDatePicker
              value={newEventDate}
              onChange={setNewEventDate}
              placeholder="انتخاب تاریخ برگزاری رویداد"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">توضیح کوتاه (اختیاری)</label>
            <input
              value={newEventDesc}
              onChange={(e) => setNewEventDesc(e.target.value)}
              className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">رنگ شاخص</label>
            <div className="flex gap-2">
              {["#254EDB", "#0D9488", "#DB2777", "#7C3AED", "#D97706"].map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setNewEventColor(c)}
                  className={`h-7 w-7 rounded-full cursor-pointer border-2 ${
                    newEventColor === c ? "border-[var(--ink-primary)]" : "border-transparent"
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setEventModalOpen(false)}>
              انصراف
            </Button>
            <Button type="submit" loading={creatingEvent}>
              ایجاد رویداد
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
      <TasksWorkspaceInner />
    </Suspense>
  );
}
