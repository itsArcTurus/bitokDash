"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  GitBranch,
  Link2,
  MessageSquare,
  Plus,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { JalaliDatePicker } from "@/components/ui/jalali-date-picker";
import { SearchableTaskSelect } from "@/components/ui/searchable-task-select";
import { useApp } from "@/components/providers/app-context";
import { useToast } from "@/components/ui/toast";
import {
  PRIORITY_META,
  TASK_STATUS_META,
  TASK_STATUSES,
  getCategoryLabel,
  type TaskPriority,
  type TaskStatus,
} from "@/lib/constants";
import { formatRelativeJalali, toPersianDigits } from "@/lib/jalali";
import type { HydratedTask } from "@/lib/task-queries";
import {
  TransitionReasonModal,
  statusNeedsReasonModal,
  type TransitionModalSubmit,
} from "./transition-reason-modal";
import { V2TaskDetailModal } from "./v2-task-detail-modal";

interface SubtaskItem {
  id: string;
  title: string;
  isCompleted: boolean;
}

interface CommentItem {
  id: string;
  content: string;
  kind: string;
  createdAt: string;
  authorName: string;
  authorAvatarColor: string;
}

interface DependentItem {
  id: string;
  title: string;
  status: TaskStatus;
  bitName: string;
  assigneeName: string | null;
}

export function TaskDetailDrawer({
  taskId,
  allTasks = [],
  homeTask,
  onHomeComplete,
  v2Mode = false,
  onClose,
  onChanged,
  onSelectTask,
  planning,
}: {
  taskId: string | null;
  allTasks?: HydratedTask[];
  homeTask?: HydratedTask;
  onHomeComplete?: () => void;
  v2Mode?: boolean;
  onClose: () => void;
  onChanged: () => Promise<void> | void;
  planning?: React.ReactNode;
  onSelectTask?: (id: string) => void;
}) {
  if (v2Mode) {
    return (
      <V2TaskDetailModal
        taskId={taskId}
        onClose={onClose}
        onChanged={onChanged}
        onSelectTask={onSelectTask}
        planning={planning}
      />
    );
  }
  return (
    <LegacyTaskDetailDrawer
      taskId={taskId}
      allTasks={allTasks}
      homeTask={homeTask}
      onHomeComplete={onHomeComplete}
      onClose={onClose}
      onChanged={onChanged}
      onSelectTask={onSelectTask}
    />
  );
}

function LegacyTaskDetailDrawer({
  taskId,
  allTasks = [],
  homeTask,
  onHomeComplete,
  onClose,
  onChanged,
  onSelectTask,
}: {
  taskId: string | null;
  allTasks?: HydratedTask[];
  homeTask?: HydratedTask;
  onHomeComplete?: () => void;
  onClose: () => void;
  onChanged: () => Promise<void> | void;
  onSelectTask?: (id: string) => void;
}) {
  const { me } = useApp();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(false);
  const [task, setTask] = useState<HydratedTask | null>(null);
  const [subtasks, setSubtasks] = useState<SubtaskItem[]>([]);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [prerequisites, setPrerequisites] = useState<DependentItem[]>([]);
  const [dependents, setDependents] = useState<DependentItem[]>([]);
  const [fallbackTasks, setFallbackTasks] = useState<HydratedTask[]>([]);
  const [selectedPrereqId, setSelectedPrereqId] = useState("");
  const [availableTags, setAvailableTags] = useState<
    Array<{ id: string; name: string; color: string }>
  >([]);

  const [newSubtask, setNewSubtask] = useState("");
  const [newComment, setNewComment] = useState("");
  const [commentKind, setCommentKind] = useState<"comment" | "progress">("comment");
  const [reasonModalTarget, setReasonModalTarget] = useState<
    "blocked" | "pause_requested" | "cancelled" | null
  >(null);
  const [reassignId, setReassignId] = useState<string>("");

  const loadDetail = useCallback(async () => {
    if (!taskId) return;
    setLoading(true);
    try {
      const [detailRes, tagsRes] = await Promise.all([
        fetch(`/api/tasks/${taskId}`, { cache: "no-store" }),
        homeTask ? null : fetch("/api/tags", { cache: "no-store" }),
      ]);
      if (detailRes.ok) {
        const d = await detailRes.json();
        setTask(homeTask && homeTask.id === d.task.id ? homeTask : d.task);
        setSubtasks(homeTask ? (d.subtasks ?? []).map((sub: { id: string; title: string; status: string }) => ({
          ...sub, isCompleted: sub.status === "completed",
        })) : d.subtasks ?? []);
        setComments(d.comments ?? []);
        setPrerequisites(d.prerequisites ?? []);
        setDependents(d.dependents ?? []);
        setReassignId(d.task?.assigneeId ?? "");

        if (allTasks.length === 0 && d.task?.termId) {
          const tasksRes = await fetch(
            `/api/tasks?termId=${encodeURIComponent(d.task.termId)}`,
            { cache: "no-store" }
          );
          if (tasksRes.ok) {
            const td = await tasksRes.json();
            setFallbackTasks(td.tasks ?? []);
          }
        }
      }
      if (tagsRes?.ok) {
        const td = await tagsRes.json();
        setAvailableTags(td.tags ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [taskId, allTasks.length, homeTask]);

  useEffect(() => {
    if (taskId) {
      setSelectedPrereqId("");
      loadDetail();
    } else {
      setTask(null);
      setPrerequisites([]);
      setDependents([]);
    }
  }, [taskId, loadDetail]);

  const isMentorOfTask = Boolean(
    task &&
      me &&
      task.tags.some((tg) => me.permissions.mentorTagIds?.includes(tg.id))
  );

  const canManageTask = !homeTask && Boolean(
    task &&
      me &&
      (me.permissions.isSecretary ||
        me.permissions.coordinatedBitIds.includes(task.bitId))
  );

  const canActOnTask = !homeTask && Boolean(
    task && me && (canManageTask || task.assigneeId === me.user.id)
  );

  const canComment = !homeTask && Boolean(
    task &&
      me &&
      (canActOnTask ||
        isMentorOfTask ||
        me.permissions.isCoreCircle ||
        me.permissions.memberBitIds.includes(task.bitId) ||
        me.permissions.mentorBitIds.includes(task.bitId))
  );

  const updateFields = async (patch: Record<string, unknown>) => {
    if (!task) return;
    const res = await fetch(`/api/tasks/${task.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || "خطا در ویرایش تسک.", "error");
      return;
    }
    await loadDetail();
    await onChanged();
    window.dispatchEvent(new Event("bitok:data-changed"));
  };

  const transitionStatus = async (payload: Record<string, unknown>) => {
    if (!task) return;
    const res = await fetch(`/api/tasks/${task.id}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || "خطا در تغییر وضعیت.");
    }
    showToast("وضعیت تسک به‌روزرسانی شد.", "success");
    await loadDetail();
    await onChanged();
    window.dispatchEvent(new Event("bitok:data-changed"));
  };

  const handleStatusSelect = async (next: TaskStatus) => {
    if (!task || next === task.status) return;
    if (statusNeedsReasonModal(next)) {
      setReasonModalTarget(next);
      return;
    }
    try {
      await transitionStatus({ status: next });
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "خطا", "error");
    }
  };

  const handleAddSubtask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!task || !newSubtask.trim()) return;
    const title = newSubtask.trim();
    setNewSubtask("");
    const optimistic: SubtaskItem = {
      id: `tmp-${Date.now()}`,
      title,
      isCompleted: false,
    };
    setSubtasks((prev) => [...prev, optimistic]);
    const res = await fetch(`/api/tasks/${task.id}/subtasks`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    });
    if (res.ok) {
      await loadDetail();
      await onChanged();
    }
  };

  const toggleSubtask = async (sub: SubtaskItem) => {
    if (!task || !canActOnTask) return;
    setSubtasks((prev) =>
      prev.map((s) =>
        s.id === sub.id ? { ...s, isCompleted: !s.isCompleted } : s
      )
    );
    await fetch(`/api/tasks/${task.id}/subtasks`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        subtaskId: sub.id,
        isCompleted: !sub.isCompleted,
      }),
    });
    await onChanged();
  };

  const deleteSubtask = async (subId: string) => {
    if (!task || !canActOnTask) return;
    setSubtasks((prev) => prev.filter((s) => s.id !== subId));
    await fetch(`/api/tasks/${task.id}/subtasks`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ subtaskId: subId }),
    });
    await onChanged();
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!task || !newComment.trim()) return;
    const res = await fetch(`/api/tasks/${task.id}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: newComment.trim(), kind: commentKind }),
    });
    if (res.ok) {
      setNewComment("");
      await loadDetail();
      await onChanged();
    } else {
      const d = await res.json();
      showToast(d.error || "ثبت کامنت ناموفق بود.", "error");
    }
  };

  const handleSoftDelete = async () => {
    if (!task || !canManageTask) return;
    const res = await fetch(`/api/tasks/${task.id}`, { method: "DELETE" });
    if (res.ok) {
      showToast("تسک به بخش حذف‌شده‌ها منتقل شد (قابل بازیابی).", "info");
      onClose();
      await onChanged();
      window.dispatchEvent(new Event("bitok:data-changed"));
    }
  };

  const toggleTag = async (tagId: string) => {
    if (!task || !canManageTask) return;
    const currentIds = task.tags.map((t) => t.id);
    const nextIds = currentIds.includes(tagId)
      ? currentIds.filter((id) => id !== tagId)
      : [...currentIds, tagId];
    await updateFields({ tagIds: nextIds });
  };

  const candidateTasks = allTasks.length > 0 ? allTasks : fallbackTasks;
  const existingPrereqSet = new Set(prerequisites.map((p) => p.id));
  const selectablePrereqs = task
    ? candidateTasks.filter(
        (t) =>
          t.id !== task.id &&
          t.status !== "completed" &&
          t.status !== "cancelled" &&
          !existingPrereqSet.has(t.id)
      )
    : [];

  const handleAddPrerequisite = async () => {
    if (!task || !canManageTask || !selectedPrereqId) return;
    const nextIds = Array.from(
      new Set([...prerequisites.map((p) => p.id), selectedPrereqId])
    );
    await updateFields({ dependsOnTaskIds: nextIds });
    setSelectedPrereqId("");
  };

  const handleRemovePrerequisite = async (prereqId: string) => {
    if (!task || !canManageTask) return;
    const nextIds = prerequisites
      .map((p) => p.id)
      .filter((id) => id !== prereqId);
    await updateFields({ dependsOnTaskIds: nextIds });
  };

  return (
    <>
      <Modal
        open={Boolean(taskId)}
        onClose={onClose}
        title={task?.title ?? "جزئیات تسک"}
        subtitle={
          task ? `${task.bitName} · ایجاد توسط ${task.creatorName}` : undefined
        }
        maxWidthClass="max-w-3xl"
      >
        {canManageTask && task && !task.deletedAt && (
          <div className="flex justify-end mb-3">
            <button
              type="button"
              onClick={handleSoftDelete}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] px-2.5 py-1 text-xs text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>انتقال به حذف‌شده‌ها</span>
            </button>
          </div>
        )}
        {loading || !task ? (
          <div className="space-y-4">
            <Skeleton className="h-10 rounded-xl" />
            <Skeleton className="h-24 rounded-xl" />
            <Skeleton className="h-32 rounded-xl" />
          </div>
        ) : (
          <div className="space-y-6">
            {/* Quick Action Banners */}
            {task.blockingCleared && canActOnTask && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 dark:bg-emerald-950/30 dark:border-emerald-800 p-3.5 text-xs">
                <span className="text-emerald-800 dark:text-emerald-200 font-medium">
                  تسک پیش‌نیاز ({task.blockedByTaskTitle}) تکمیل شده است!
                </span>
                <Button
                  size="sm"
                  className="bg-emerald-600 hover:bg-emerald-700 shrink-0"
                  onClick={() => transitionStatus({ status: "in_progress" })}
                >
                  ادامه کار
                </Button>
              </div>
            )}

            {task.status === "pause_requested" && canManageTask && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 dark:bg-amber-950/30 dark:border-amber-800 p-4 space-y-3">
                <div className="text-xs font-bold text-amber-900 dark:text-amber-200">
                  بررسی درخواست وقفه / انصراف ({getCategoryLabel("pause", task.pauseCategory)})
                </div>
                <p className="text-xs text-amber-800 dark:text-amber-300 leading-5">
                  {task.pauseReason}
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <select
                    value={reassignId}
                    onChange={(e) => setReassignId(e.target.value)}
                    className="h-8 rounded-lg border border-amber-300 dark:border-amber-700 bg-[var(--bg-surface)] px-2 text-xs"
                  >
                    <option value="">بدون مسئول (برای واگذاری بعدی)</option>
                    {me?.members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.fullName}
                      </option>
                    ))}
                  </select>
                  <Button
                    size="sm"
                    onClick={() =>
                      transitionStatus({
                        status: "in_progress",
                        resolution: "approve_reassign",
                        newAssigneeId: reassignId || null,
                      })
                    }
                  >
                    تأیید و واگذاری مجدد
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      transitionStatus({
                        status: "in_progress",
                        resolution: "reject_resume",
                      })
                    }
                  >
                    ادامه با مسئول فعلی
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() =>
                      transitionStatus({
                        status: "cancelled",
                        resolution: "approve_cancel",
                        cancelCategory: "other",
                        cancelReason: task.pauseReason || "تأیید انصراف و لغو توسط مدیر",
                      })
                    }
                  >
                    تأیید و لغو
                  </Button>
                </div>
              </div>
            )}

            {/* Status & Core Metadata */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4">
              <div>
                <label className="block text-[11px] font-medium text-[var(--ink-muted)] mb-1">
                  وضعیت تسک
                </label>
                {onHomeComplete ? (
                  <Button size="sm" onClick={onHomeComplete}>تکمیل تسک</Button>
                ) : canActOnTask ? (
                  <select
                    value={task.status}
                    onChange={(e) => handleStatusSelect(e.target.value as TaskStatus)}
                    className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold outline-none"
                  >
                    {TASK_STATUSES.map((st) => (
                      <option
                        key={st}
                        value={st}
                        disabled={st === "cancelled" && !canManageTask}
                      >
                        {TASK_STATUS_META[st].label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <Badge className={TASK_STATUS_META[task.status].pillClass}>
                    {homeTask && !task.assigneeId ? "بدون مسئول" : TASK_STATUS_META[task.status].label}
                  </Badge>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[var(--ink-muted)] mb-1">
                  مسئول انجام کار
                </label>
                {canManageTask ? (
                  <select
                    value={task.assigneeId ?? ""}
                    onChange={(e) =>
                      updateFields({ assigneeId: e.target.value || null })
                    }
                    className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs outline-none"
                  >
                    <option value="">بدون مسئول</option>
                    {me?.members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.fullName}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="h-9 flex items-center text-xs font-medium">
                    {task.assigneeName ?? "بدون مسئول"}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[var(--ink-muted)] mb-1">
                  اولویت
                </label>
                {canManageTask ? (
                  <select
                    value={task.priority}
                    onChange={(e) =>
                      updateFields({ priority: e.target.value as TaskPriority })
                    }
                    className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs outline-none"
                  >
                    <option value="low">کم</option>
                    <option value="normal">عادی</option>
                    <option value="high">زیاد</option>
                  </select>
                ) : (
                  <Badge className={PRIORITY_META[task.priority].pillClass}>
                    {PRIORITY_META[task.priority].label}
                  </Badge>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[var(--ink-muted)] mb-1">
                  ددلاین شمسی
                </label>
                {canManageTask ? (
                  <JalaliDatePicker
                    value={task.deadline}
                    onChange={(iso) => updateFields({ deadline: iso })}
                  />
                ) : (
                  <div className="h-9 flex items-center text-xs tabular-nums">
                    {task.relativeDeadline.label}
                  </div>
                )}
              </div>
            </div>

            {/* Structured Status Reasons (Blocked / Cancelled) */}
            {task.status === "blocked" && (
              <div className="rounded-xl border border-rose-200 bg-rose-50/60 dark:bg-rose-950/30 dark:border-rose-800 p-3.5 text-xs space-y-1.5">
                <div className="font-bold text-rose-800 dark:text-rose-200">
                  علت توقف: {getCategoryLabel("block", task.blockCategory)}
                </div>
                {task.blockedByTaskId && (
                  <button
                    type="button"
                    onClick={() => onSelectTask?.(task.blockedByTaskId!)}
                    className="inline-flex items-center gap-1.5 font-medium text-[var(--accent)] hover:underline cursor-pointer"
                  >
                    <Link2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                    مسدود شده توسط: {task.blockedByTaskTitle}
                  </button>
                )}
                {task.blockReason && (
                  <p className="text-rose-700 dark:text-rose-300 leading-5">
                    {task.blockReason}
                  </p>
                )}
              </div>
            )}

            {task.status === "cancelled" && task.cancelReason && (
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recessed)] p-3.5 text-xs space-y-1">
                <div className="font-bold text-[var(--ink-primary)]">
                  دلیل لغو: {getCategoryLabel("cancel", task.cancelCategory)}
                </div>
                <p className="text-[var(--ink-muted)] leading-5">{task.cancelReason}</p>
              </div>
            )}

            {/* Description */}
            <div>
              <h3 className="text-xs font-bold text-[var(--ink-primary)] mb-1.5">
                توضیحات
              </h3>
              <p className="text-xs leading-6 text-[var(--ink-muted)] whitespace-pre-wrap rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
                {task.description || "توضیح تکمیلی ثبت نشده است."}
              </p>
            </div>

            {/* Tags */}
            <div>
              <h3 className="text-xs font-bold text-[var(--ink-primary)] mb-2">
                تگ‌های رویداد و موضوع
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {availableTags.map((tg) => {
                  const active = task.tags.some((t) => t.id === tg.id);
                  return (
                    <button
                      key={tg.id}
                      type="button"
                      disabled={!canManageTask}
                      onClick={() => toggleTag(tg.id)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer disabled:cursor-default ${
                        active
                          ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                          : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                      }`}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: tg.color }}
                      />
                      {tg.name}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Prerequisites (Critical Path Dependencies) */}
            <div>
              <h3 className="flex items-center gap-1.5 text-xs font-bold text-[var(--ink-primary)] mb-2">
                <GitBranch className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.75} />
                پیش‌نیازهای مسیر کاری (وابستگی‌ها)
              </h3>
              {prerequisites.length > 0 ? (
                <div className="flex flex-wrap gap-1.5 mb-2.5">
                  {prerequisites.map((p) => {
                    const isActiveBlocker =
                      task.status === "blocked" && task.blockedByTaskId === p.id;
                    return (
                      <div
                        key={p.id}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs"
                      >
                        <button
                          type="button"
                          onClick={() => onSelectTask?.(p.id)}
                          className="inline-flex items-center gap-1.5 font-medium text-[var(--ink-primary)] hover:text-[var(--accent)] transition-colors cursor-pointer"
                        >
                          <span
                            className="h-2 w-2 rounded-full shrink-0"
                            style={{
                              backgroundColor:
                                TASK_STATUS_META[p.status]?.dotColor ?? "#64748b",
                            }}
                          />
                          <span className="truncate max-w-[190px]">{p.title}</span>
                          <span className="text-[10px] text-[var(--ink-muted)]">
                            ({p.bitName})
                          </span>
                        </button>
                        {canManageTask && !isActiveBlocker && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemovePrerequisite(p.id);
                            }}
                            aria-label={`حذف پیش‌نیاز ${p.title}`}
                            className="rounded-full p-0.5 text-[var(--ink-subtle)] hover:bg-rose-500/15 hover:text-rose-600 transition-colors cursor-pointer"
                          >
                            <X className="h-3 w-3" strokeWidth={2} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-[var(--ink-subtle)] mb-2">
                  پیش‌نیازی برای این تسک ثبت نشده است.
                </p>
              )}

              {canManageTask && (
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex-1 min-w-[200px]">
                    <SearchableTaskSelect
                      ariaLabel="انتخاب تسک پیش‌نیاز"
                      placeholder="جستجو و انتخاب تسک پیش‌نیاز..."
                      compact
                      disabled={selectablePrereqs.length === 0}
                      value={selectedPrereqId}
                      onChange={setSelectedPrereqId}
                      tasks={selectablePrereqs}
                    />
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={!selectedPrereqId}
                    onClick={handleAddPrerequisite}
                  >
                    <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>افزودن پیش‌نیاز</span>
                  </Button>
                </div>
              )}
            </div>

            {/* Dependency Chain (Dependents) */}
            {dependents.length > 0 && (
              <div>
                <h3 className="text-xs font-bold text-[var(--ink-primary)] mb-2">
                  تسک‌هایی که منتظر تکمیل این تسک هستند ({toPersianDigits(dependents.length)})
                </h3>
                <div className="space-y-1.5">
                  {dependents.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => onSelectTask?.(d.id)}
                      className="flex w-full items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-right text-xs hover:border-[var(--accent)] cursor-pointer"
                    >
                      <span className="font-medium truncate">{d.title}</span>
                      <span className="shrink-0 text-[11px] text-[var(--ink-muted)]">
                        {d.bitName}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Subtasks Checklist */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-xs font-bold text-[var(--ink-primary)]">
                  چک‌لیست مراحل انجام ({toPersianDigits(subtasks.filter((s) => s.isCompleted).length)} از{" "}
                  {toPersianDigits(subtasks.length)})
                </h3>
              </div>
              <div className="space-y-1.5">
                {subtasks.map((sub) => (
                  <div
                    key={sub.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2"
                  >
                    <button
                      type="button"
                      disabled={!canActOnTask}
                      onClick={() => toggleSubtask(sub)}
                      className="flex items-center gap-2.5 flex-1 text-right text-xs cursor-pointer disabled:cursor-default"
                    >
                      <CheckCircle2
                        className={`h-4 w-4 shrink-0 ${
                          sub.isCompleted
                            ? "text-emerald-600"
                            : "text-[var(--ink-subtle)]"
                        }`}
                        strokeWidth={1.75}
                      />
                      <span
                        className={
                          sub.isCompleted
                            ? "line-through text-[var(--ink-subtle)]"
                            : "text-[var(--ink-primary)]"
                        }
                      >
                        {sub.title}
                      </span>
                    </button>
                    {canActOnTask && (
                      <button
                        type="button"
                        onClick={() => deleteSubtask(sub.id)}
                        className="text-[var(--ink-subtle)] hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {canActOnTask && (
                <form onSubmit={handleAddSubtask} className="mt-2 flex gap-2">
                  <input
                    value={newSubtask}
                    onChange={(e) => setNewSubtask(e.target.value)}
                    placeholder="افزودن مرحله جدید..."
                    className="h-8 flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs outline-none focus:border-[var(--accent)]"
                  />
                  <Button type="submit" size="sm" variant="secondary">
                    <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                    افزودن
                  </Button>
                </form>
              )}
            </div>

            {/* Comments & Progress Log */}
            <div>
              <h3 className="flex items-center gap-1.5 text-xs font-bold text-[var(--ink-primary)] mb-2.5">
                <MessageSquare className="h-3.5 w-3.5 text-[var(--ink-muted)]" strokeWidth={1.75} />
                کامنت‌ها و گزارش پیشرفت ({toPersianDigits(comments.length)})
              </h3>
              <div className="space-y-2.5 mb-3">
                {comments.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <div className="flex items-center gap-2">
                        <span
                          className="flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold text-white"
                          style={{ backgroundColor: c.authorAvatarColor }}
                        >
                          {c.authorName.slice(0, 1)}
                        </span>
                        <span className="font-semibold text-[var(--ink-primary)]">
                          {c.authorName}
                        </span>
                        {c.kind === "progress" && (
                          <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300">
                            گزارش پیشرفت
                          </Badge>
                        )}
                        {c.kind === "pause_request" && (
                          <Badge className="bg-amber-50 text-amber-800 border-amber-200">
                            درخواست وقفه
                          </Badge>
                        )}
                      </div>
                      <span className="text-[10px] text-[var(--ink-subtle)] tabular-nums">
                        {formatRelativeJalali(c.createdAt).label}
                      </span>
                    </div>
                    <p className="text-[var(--ink-muted)] leading-5">{c.content}</p>
                  </div>
                ))}
              </div>

              {canComment && (
                <form onSubmit={handleAddComment} className="space-y-2">
                  <div className="flex items-center gap-2">
                    <select
                      value={commentKind}
                      onChange={(e) =>
                        setCommentKind(e.target.value as "comment" | "progress")
                      }
                      className="h-8 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[11px]"
                    >
                      <option value="comment">کامنت / بازخورد</option>
                      <option value="progress">گزارش پیشرفت</option>
                    </select>
                    <input
                      value={newComment}
                      onChange={(e) => setNewComment(e.target.value)}
                      placeholder="پیام یا گزارش پیشرفت بنویسید..."
                      className="h-8 flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs outline-none focus:border-[var(--accent)]"
                    />
                    <Button type="submit" size="sm">
                      <Send className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </Button>
                  </div>
                </form>
              )}
            </div>
          </div>
        )}
      </Modal>

      <TransitionReasonModal
        open={Boolean(reasonModalTarget)}
        targetStatus={reasonModalTarget}
        task={task}
        candidateBlockers={candidateTasks}
        onClose={() => setReasonModalTarget(null)}
        onConfirm={async (payload: TransitionModalSubmit) => {
          await transitionStatus(payload as unknown as Record<string, unknown>);
        }}
      />
    </>
  );
}