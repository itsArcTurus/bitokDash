"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Circle,
  Clock,
  Lock,
  PauseCircle,
  Plus,
  RotateCcw,
  Send,
  UserCheck,
  XCircle,
} from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { JalaliDatePicker } from "@/components/ui/jalali-date-picker";
import { useApp } from "@/components/providers/app-context";
import { useToast } from "@/components/ui/toast";
import { formatJalali, formatRelativeJalali, toPersianDigits } from "@/lib/jalali";

interface V2TaskDetail {
  id: string;
  eventId: string;
  parentTaskId: string | null;
  roleId: string | null;
  title: string;
  description: string;
  assigneeId: string | null;
  assigneeName: string | null;
  status: "in_progress" | "paused" | "completed" | "cancelled" | "unassigned";
  dueAt: string | null;
  createdAt: string;
}

interface V2Subtask {
  id: string;
  title: string;
  status: "in_progress" | "paused" | "completed" | "cancelled" | "unassigned";
  assigneeId: string | null;
  assigneeName: string | null;
}

interface V2RequestRow {
  id: string;
  kind: "pause" | "withdrawal";
  status: "pending" | "approved" | "rejected" | "reassigned";
  reason: string;
  decisionNote: string | null;
  requesterId: string;
  requesterName: string;
  reviewerId: string;
  reviewerName: string;
  createdAt: string;
}

interface V2AssignmentRow {
  id: string;
  assigneeName: string;
  assignedByName: string;
  assignedAt: string;
}

interface CircleMemberOpt {
  userId: string;
  fullName: string;
}

interface CircleRoleOpt {
  id: string;
  title: string;
}

const V2_STATUS_BADGE: Record<
  V2TaskDetail["status"],
  { label: string; pillClass: string }
> = {
  in_progress: {
    label: "در حال انجام",
    pillClass: "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800",
  },
  unassigned: {
    label: "بدون مسئول",
    pillClass: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800",
  },
  paused: {
    label: "متوقف",
    pillClass: "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800",
  },
  completed: {
    label: "تکمیل‌شده",
    pillClass: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800",
  },
  cancelled: {
    label: "لغوشده",
    pillClass: "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
  },
};

export function V2TaskDetailModal({
  taskId,
  onClose,
  onChanged,
  onSelectTask,
}: {
  taskId: string | null;
  onClose: () => void;
  onChanged: () => Promise<void> | void;
  onSelectTask?: (id: string) => void;
}) {
  const { me } = useApp();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [task, setTask] = useState<V2TaskDetail | null>(null);
  const [subtasks, setSubtasks] = useState<V2Subtask[]>([]);
  const [requests, setRequests] = useState<V2RequestRow[]>([]);
  const [assignments, setAssignments] = useState<V2AssignmentRow[]>([]);

  const [eventTitle, setEventTitle] = useState("");
  const [eventStatus, setEventStatus] = useState<"active" | "completed" | "archived">("active");
  const [canManageCircle, setCanManageCircle] = useState(false);
  const [canManageRole, setCanManageRole] = useState(false);
  const [circleMembers, setCircleMembers] = useState<CircleMemberOpt[]>([]);
  const [circleRoles, setCircleRoles] = useState<CircleRoleOpt[]>([]);

  const [newSubtaskTitle, setNewSubtaskTitle] = useState("");
  const [newSubtaskAssignee, setNewSubtaskAssignee] = useState("");
  const [reqKind, setReqKind] = useState<"pause" | "withdrawal">("pause");
  const [reqReason, setReqReason] = useState("");
  const [reassignTargetByReq, setReassignTargetByReq] = useState<Record<string, string>>({});

  const loadDetail = useCallback(async () => {
    if (!taskId) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/tasks/${encodeURIComponent(taskId)}`, {
        cache: "no-store",
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        showToast(d.error || "خطا در دریافت جزئیات تسک.", "error");
        setTask(null);
        return;
      }
      const d = await res.json();
      const loadedTask: V2TaskDetail = d.task;
      setTask(loadedTask);
      setSubtasks(d.subtasks ?? []);
      setRequests(d.requests ?? []);
      setAssignments(d.assignments ?? []);

      const circleEntry = me?.circles.find((c) => c.id === loadedTask.eventId);
      setEventTitle(circleEntry?.title ?? "");
      setEventStatus(circleEntry?.status ?? "active");
      const managesCircle = Boolean(circleEntry?.permissions.canManageCircle);
      const managesRole = Boolean(
        loadedTask.roleId && circleEntry?.mentoredRoleIds.includes(loadedTask.roleId)
      );
      setCanManageCircle(managesCircle);
      setCanManageRole(managesRole);

      const cRes = await fetch(`/api/circles/${encodeURIComponent(loadedTask.eventId)}`, {
        cache: "no-store",
      }).catch(() => null);
      if (cRes?.ok) {
        const cd = await cRes.json();
        const rawMembers: Array<{ userId: string; fullName: string; leftAt?: string | null }> =
          Array.isArray(cd.members) ? cd.members : [];
        const activeMembers = rawMembers
          .filter((m) => !m.leftAt)
          .map((m) => ({ userId: m.userId, fullName: m.fullName }));
        if (cd.circle?.ownerId && !activeMembers.some((m) => m.userId === cd.circle.ownerId)) {
          const ownerUser = me?.members.find((u) => u.id === cd.circle.ownerId);
          activeMembers.unshift({
            userId: cd.circle.ownerId,
            fullName: ownerUser?.fullName ?? "مسئول رویداد",
          });
        }
        setCircleMembers(activeMembers);
        setCircleRoles(Array.isArray(cd.roles) ? cd.roles : []);
      }
    } finally {
      setLoading(false);
    }
  }, [taskId, me?.circles, me?.members, showToast]);

  useEffect(() => {
    if (taskId) {
      void loadDetail();
    } else {
      setTask(null);
    }
  }, [taskId, loadDetail]);

  const isEventActive = eventStatus === "active";
  const canManageThisTask = isEventActive && (canManageCircle || canManageRole);
  const isAssignee = Boolean(me && task?.assigneeId === me.user.id);
  const canComplete =
    isEventActive &&
    task?.status !== "completed" &&
    task?.status !== "cancelled" &&
    Boolean(task?.assigneeId) &&
    (canManageCircle || canManageRole || isAssignee);

  const runAction = async (
    url: string,
    body: Record<string, unknown>,
    successMsg: string
  ) => {
    setBusy(true);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(d.error || "عملیات انجام نشد.", "error");
        return false;
      }
      showToast(successMsg, "success");
      await loadDetail();
      await onChanged();
      return true;
    } finally {
      setBusy(false);
    }
  };

  const handlePatch = async (patch: Record<string, unknown>, successMsg: string) => {
    if (!task) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/tasks/${encodeURIComponent(task.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(d.error || "ویرایش تسک ناموفق بود.", "error");
        return;
      }
      showToast(successMsg, "success");
      await loadDetail();
      await onChanged();
    } finally {
      setBusy(false);
    }
  };

  const handleAddSubtask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!task || !newSubtaskTitle.trim()) return;
    const ok = await runAction(
      `/api/tasks/${encodeURIComponent(task.id)}/subtasks`,
      {
        title: newSubtaskTitle.trim(),
        assigneeId: newSubtaskAssignee || null,
      },
      "زیرتسک جدید ثبت شد."
    );
    if (ok) {
      setNewSubtaskTitle("");
      setNewSubtaskAssignee("");
    }
  };

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!task || reqReason.trim().length < 2) {
      showToast("لطفاً دلیل درخواست را بنویسید.", "error");
      return;
    }
    const ok = await runAction(
      `/api/tasks/${encodeURIComponent(task.id)}/requests`,
      { kind: reqKind, reason: reqReason.trim() },
      "درخواست ثبت شد و منتظر بررسی است (وضعیت اجرایی تسک تغییر نکرد)."
    );
    if (ok) setReqReason("");
  };

  return (
    <Modal
      open={Boolean(taskId)}
      onClose={onClose}
      title={task ? task.title : "جزئیات تسک"}
      maxWidthClass="max-w-2xl"
    >
      {loading || !task ? (
        <div className="space-y-3">
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      ) : (
        <div className="space-y-5 text-xs">
          {/* Status & Context Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recessed)]/50 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge className={V2_STATUS_BADGE[task.status].pillClass}>
                {V2_STATUS_BADGE[task.status].label}
              </Badge>
              {eventTitle && (
                <Badge className="bg-[var(--bg-recessed)] text-[var(--ink-muted)] border-[var(--border-hairline)]">
                  رویداد: {eventTitle}
                </Badge>
              )}
              {task.roleId && (
                <Badge className="bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent)]/30">
                  نقش: {circleRoles.find((r) => r.id === task.roleId)?.title ?? "نقش کاری"}
                </Badge>
              )}
              {!isEventActive && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                  <Lock className="h-3 w-3" />
                  رویداد بسته است (فقط خواندنی)
                </span>
              )}
            </div>

            {task.dueAt && (
              <span className="inline-flex items-center gap-1 text-[11px] text-[var(--ink-muted)] tabular-nums">
                <Clock className="h-3.5 w-3.5" />
                {formatJalali(task.dueAt)} ({formatRelativeJalali(task.dueAt).label})
              </span>
            )}
          </div>

          {task.description && (
            <p className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 leading-relaxed text-[var(--ink-primary)]">
              {task.description}
            </p>
          )}

          {/* Execution Actions */}
          {isEventActive && (
            <div className="flex flex-wrap items-center gap-2">
              {canComplete && (
                <Button
                  size="sm"
                  variant="primary"
                  disabled={busy}
                  onClick={() =>
                    void runAction(
                      `/api/tasks/${encodeURIComponent(task.id)}/complete`,
                      {},
                      "تسک تکمیل شد."
                    )
                  }
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>تکمیل تسک</span>
                </Button>
              )}

              {canManageThisTask && task.status === "paused" && (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() =>
                    void runAction(
                      `/api/tasks/${encodeURIComponent(task.id)}/resume`,
                      {},
                      "تسک از سر گرفته شد."
                    )
                  }
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>ازسرگیری تسک</span>
                </Button>
              )}

              {canManageCircle &&
                task.status !== "completed" &&
                task.status !== "cancelled" && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      void runAction(
                        `/api/tasks/${encodeURIComponent(task.id)}/cancel`,
                        {},
                        "تسک لغو شد."
                      )
                    }
                    className="text-rose-600 hover:border-rose-400"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    <span>لغو تسک</span>
                  </Button>
                )}
            </div>
          )}

          {/* Assignee, Role & Due Date Controls */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3">
            <div>
              <label className="block text-[11px] text-[var(--ink-muted)] mb-1">
                مسئول تسک (اعضای همین دایره)
              </label>
              {canManageThisTask ? (
                <select
                  value={task.assigneeId ?? ""}
                  disabled={busy}
                  onChange={(e) =>
                    void runAction(
                      `/api/tasks/${encodeURIComponent(task.id)}/assign`,
                      { assigneeId: e.target.value || null },
                      "مسئول تسک به‌روزرسانی شد."
                    )
                  }
                  className="h-8 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-xs outline-none"
                >
                  <option value="">بدون مسئول</option>
                  {circleMembers.map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {m.fullName}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="inline-flex items-center gap-1.5 h-8 text-xs font-medium text-[var(--ink-primary)]">
                  <UserCheck className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                  <span>{task.assigneeName ?? "بدون مسئول"}</span>
                </div>
              )}
            </div>

            <div>
              <label className="block text-[11px] text-[var(--ink-muted)] mb-1">
                نقش کاری
              </label>
              {canManageCircle && isEventActive ? (
                <select
                  value={task.roleId ?? ""}
                  disabled={busy}
                  onChange={(e) =>
                    void handlePatch(
                      { roleId: e.target.value || null },
                      "نقش کاری تسک تغییر کرد."
                    )
                  }
                  className="h-8 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-xs outline-none"
                >
                  <option value="">بدون نقش کاری</option>
                  {circleRoles.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.title}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="h-8 flex items-center text-xs text-[var(--ink-primary)]">
                  {circleRoles.find((r) => r.id === task.roleId)?.title ?? "تعیین‌نشده"}
                </div>
              )}
            </div>

            <div>
              <label className="block text-[11px] text-[var(--ink-muted)] mb-1">
                موعد انجام
              </label>
              {canManageThisTask ? (
                <JalaliDatePicker
                  value={task.dueAt}
                  onChange={(next) => void handlePatch({ dueAt: next }, "ددلاین تسک تغییر کرد.")}
                  compact
                />
              ) : (
                <div className="h-8 flex items-center text-xs text-[var(--ink-muted)] tabular-nums">
                  {task.dueAt ? formatJalali(task.dueAt) : "ندارد"}
                </div>
              )}
            </div>
          </div>

          {/* Subtasks */}
          <div className="space-y-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-[var(--ink-primary)]">
                زیرتسک‌ها ({toPersianDigits(subtasks.length)})
              </h3>
            </div>

            {subtasks.length === 0 ? (
              <p className="text-[11px] text-[var(--ink-muted)]">
                هنوز زیرتسکی ثبت نشده است.
              </p>
            ) : (
              <div className="space-y-1.5">
                {subtasks.map((st) => {
                  const canFinishSub =
                    isEventActive &&
                    st.status !== "completed" &&
                    st.status !== "cancelled" &&
                    Boolean(st.assigneeId) &&
                    (canManageThisTask || st.assigneeId === me?.user.id);
                  return (
                    <div
                      key={st.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <button
                          type="button"
                          disabled={!canFinishSub || busy}
                          onClick={() =>
                            void runAction(
                              `/api/tasks/${encodeURIComponent(st.id)}/complete`,
                              {},
                              "زیرتسک تکمیل شد."
                            )
                          }
                          className="text-[var(--ink-muted)] hover:text-emerald-600 disabled:opacity-40 cursor-pointer"
                        >
                          {st.status === "completed" ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                          ) : (
                            <Circle className="h-4 w-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectTask?.(st.id)}
                          className={`text-right truncate hover:text-[var(--accent)] cursor-pointer ${
                            st.status === "completed" ? "line-through text-[var(--ink-muted)]" : ""
                          }`}
                        >
                          {st.title}
                        </button>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[11px] text-[var(--ink-muted)]">
                          {st.assigneeName ?? "بدون مسئول"}
                        </span>
                        <Badge className={V2_STATUS_BADGE[st.status].pillClass}>
                          {V2_STATUS_BADGE[st.status].label}
                        </Badge>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {canManageThisTask && (
              <form onSubmit={handleAddSubtask} className="flex flex-wrap items-center gap-2 pt-1">
                <input
                  value={newSubtaskTitle}
                  onChange={(e) => setNewSubtaskTitle(e.target.value)}
                  placeholder="عنوان زیرتسک جدید..."
                  className="h-8 flex-1 min-w-[160px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs outline-none focus:border-[var(--accent)]"
                />
                <select
                  value={newSubtaskAssignee}
                  onChange={(e) => setNewSubtaskAssignee(e.target.value)}
                  className="h-8 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-xs outline-none"
                >
                  <option value="">بدون مسئول</option>
                  {circleMembers.map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {m.fullName}
                    </option>
                  ))}
                </select>
                <Button type="submit" size="sm" disabled={busy || !newSubtaskTitle.trim()}>
                  <Plus className="h-3.5 w-3.5" />
                  <span>افزودن</span>
                </Button>
              </form>
            )}
          </div>

          {/* Independent Pause / Withdrawal Requests */}
          <div className="space-y-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3">
            <div className="flex items-center gap-2">
              <PauseCircle className="h-4 w-4 text-amber-500" />
              <h3 className="font-bold text-[var(--ink-primary)]">
                درخواست‌های وقفه و انصراف ({toPersianDigits(requests.length)})
              </h3>
            </div>

            {requests.length > 0 && (
              <div className="space-y-2">
                {requests.map((r) => {
                  const canResolve =
                    isEventActive &&
                    r.status === "pending" &&
                    (r.reviewerId === me?.user.id || canManageThisTask);
                  return (
                    <div
                      key={r.id}
                      className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Badge
                            className={
                              r.kind === "withdrawal"
                                ? "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800"
                                : "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800"
                            }
                          >
                            {r.kind === "withdrawal" ? "انصراف" : "وقفه"}
                          </Badge>
                          <span className="font-semibold">{r.requesterName}</span>
                          <span className="text-[11px] text-[var(--ink-muted)]">
                            ← بررسی‌کننده: {r.reviewerName}
                          </span>
                        </div>
                        <Badge
                          className={
                            r.status === "pending"
                              ? "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800"
                              : r.status === "rejected"
                                ? "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800"
                                : "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800"
                          }
                        >
                          {r.status === "pending"
                            ? "در انتظار بررسی"
                            : r.status === "approved"
                              ? "تاییدشده"
                              : r.status === "reassigned"
                                ? "واگذارشده"
                                : "ردشده"}
                        </Badge>
                      </div>
                      <p className="text-[var(--ink-muted)]">{r.reason}</p>

                      {canResolve && (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <Button
                            size="sm"
                            variant="primary"
                            disabled={busy}
                            onClick={() =>
                              void runAction(
                                `/api/requests/${encodeURIComponent(r.id)}/resolve`,
                                { decision: "approved" },
                                "درخواست تایید شد."
                              )
                            }
                          >
                            تایید
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() =>
                              void runAction(
                                `/api/requests/${encodeURIComponent(r.id)}/resolve`,
                                { decision: "rejected" },
                                "درخواست رد شد."
                              )
                            }
                          >
                            رد
                          </Button>
                          <select
                            value={reassignTargetByReq[r.id] ?? ""}
                            onChange={(e) =>
                              setReassignTargetByReq((prev) => ({
                                ...prev,
                                [r.id]: e.target.value,
                              }))
                            }
                            className="h-7 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 text-xs outline-none"
                          >
                            <option value="">انتخاب مسئول جدید...</option>
                            {circleMembers.map((m) => (
                              <option key={m.userId} value={m.userId}>
                                {m.fullName}
                              </option>
                            ))}
                          </select>
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={busy || !reassignTargetByReq[r.id]}
                            onClick={() =>
                              void runAction(
                                `/api/requests/${encodeURIComponent(r.id)}/resolve`,
                                {
                                  decision: "reassigned",
                                  newAssigneeId: reassignTargetByReq[r.id],
                                },
                                "تسک به مسئول جدید واگذار شد."
                              )
                            }
                          >
                            واگذاری مجدد
                          </Button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {isEventActive &&
              isAssignee &&
              task.status !== "completed" &&
              task.status !== "cancelled" && (
                <form onSubmit={handleSubmitRequest} className="space-y-2 pt-1 border-t border-[var(--border-hairline)]">
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={reqKind}
                      onChange={(e) => setReqKind(e.target.value as "pause" | "withdrawal")}
                      className="h-8 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-xs outline-none"
                    >
                      <option value="pause">درخواست وقفه</option>
                      <option value="withdrawal">درخواست انصراف</option>
                    </select>
                    <input
                      value={reqReason}
                      onChange={(e) => setReqReason(e.target.value)}
                      placeholder="دلیل درخواست (وضعیت تسک تا تایید تغییر نمی‌کند)..."
                      className="h-8 flex-1 min-w-[180px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs outline-none focus:border-[var(--accent)]"
                    />
                    <Button type="submit" size="sm" disabled={busy || reqReason.trim().length < 2}>
                      <Send className="h-3.5 w-3.5" />
                      <span>ثبت درخواست</span>
                    </Button>
                  </div>
                </form>
              )}
          </div>

          {assignments.length > 0 && (
            <div className="space-y-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recessed)]/40 p-3">
              <div className="font-semibold text-[var(--ink-muted)]">تاریخچه واگذاری‌ها</div>
              {assignments.slice(0, 4).map((a) => (
                <div key={a.id} className="flex items-center justify-between text-[11px] text-[var(--ink-muted)]">
                  <span>
                    واگذاری به <strong>{a.assigneeName}</strong> توسط {a.assignedByName}
                  </span>
                  <span className="tabular-nums">{formatJalali(a.assignedAt)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
