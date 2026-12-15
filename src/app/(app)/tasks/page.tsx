"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CheckSquare } from "lucide-react";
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
  const [tags, setTags] = useState<Array<{ id: string; name: string }>>([]);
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
        setTasks(d.tasks ?? []);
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

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-[var(--ink-primary)]">
          فضای کار تسک‌ها
        </h1>
        <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
          ساخت سریع، تغییر فوری مسئول، بورد کانبان با Drag & Drop و تقویم شمسی رویدادها
        </p>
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
        onOpenAi={() => setAiOpen(true)}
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
      ) : filteredTasks.length === 0 ? (
        <EmptyState
          icon={CheckSquare}
          title="تسکی با این فیلتر یافت نشد"
          description="فیلترهای فعال را تغییر دهید یا از نوار بالای صفحه تسک جدید بسازید."
        />
      ) : viewMode === "table" ? (
        <TaskTable
          tasks={filteredTasks}
          onSelectTask={(id) => setFocusedTaskId(id)}
          onToggleComplete={handleToggleComplete}
          onInlineAssign={handleInlineAssign}
        />
      ) : (
        <KanbanBoard
          tasks={filteredTasks}
          onSelectTask={(id) => setFocusedTaskId(id)}
          onDropTransition={handleKanbanDrop}
          onQuickComplete={handleToggleComplete}
        />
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
        onCreated={loadData}
      />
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
