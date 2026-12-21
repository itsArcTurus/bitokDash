"use client";

import React from "react";
import { CheckCircle2, Circle, Link2, ListChecks, PauseCircle } from "lucide-react";
import { useApp } from "@/components/providers/app-context";
import { Badge } from "@/components/ui/badge";
import { PRIORITY_META, TASK_STATUS_META } from "@/lib/constants";
import { toPersianDigits } from "@/lib/jalali";
import type { HydratedTask } from "@/lib/task-queries";

export interface V2TaskTableMeta {
  status: string;
  label: string;
  pillClass: string;
  hasPendingRequest?: boolean;
  roleTitle?: string | null;
  isLocked?: boolean;
}

export function TaskTable({
  tasks,
  reorder,
  taskExtras,
  taskAction,
  onSelectTask,
  onToggleComplete,
  onInlineAssign,
  v2MetaById,
  canManageTask,
  canCompleteTask,
  eligibleMembersByTaskId,
}: {
  tasks: HydratedTask[];
  taskExtras?: (taskId: string) => React.ReactNode;
  taskAction?: (taskId: string) => React.ReactNode;
  reorder?: { start: (id: string) => void; end: () => void; drop: (id: string) => void };
  onSelectTask: (id: string) => void;
  onToggleComplete: (task: HydratedTask) => Promise<void>;
  onInlineAssign: (taskId: string, assigneeId: string | null) => Promise<void>;
  v2MetaById?: Record<string, V2TaskTableMeta>;
  canManageTask?: (task: HydratedTask) => boolean;
  canCompleteTask?: (task: HydratedTask) => boolean;
  eligibleMembersByTaskId?: Record<string, Array<{ id: string; fullName: string }>>;
}) {
  const { me } = useApp();

  return (
    <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-right text-xs">
          <thead className="border-b border-[var(--border-hairline)] bg-[var(--bg-recessed)]/65 text-[var(--ink-muted)]">
            <tr>
              <th className="w-10 px-3 py-3 font-medium"></th>
              <th className="px-3 py-3 font-semibold">عنوان تسک</th>
              <th className="px-3 py-3 font-semibold">بیت</th>
              <th className="px-3 py-3 font-semibold">مسئول</th>
              <th className="px-3 py-3 font-semibold">وضعیت</th>
              <th className="px-3 py-3 font-semibold">اولویت</th>
              <th className="px-3 py-3 font-semibold">ددلاین</th>
              {taskAction && <th scope="col" aria-label="عملیات" />}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-hairline)]">
            {tasks.map((t) => {
              const statusMeta = TASK_STATUS_META[t.status];
              const prioMeta = PRIORITY_META[t.priority];
              const v2Meta = v2MetaById?.[t.id];

              const canEditBit = canManageTask
                ? canManageTask(t)
                : Boolean(
                    me &&
                      (me.permissions.isSecretary ||
                        me.permissions.coordinatedBitIds.includes(t.bitId))
                  );
              const canComplete = canCompleteTask
                ? canCompleteTask(t)
                : Boolean(me && (canEditBit || t.assigneeId === me.user.id));
              const memberOptions =
                eligibleMembersByTaskId?.[t.id] ??
                (me?.members ?? []).map((m) => ({ id: m.id, fullName: m.fullName }));

              return (
                <tr
                  draggable={Boolean(reorder)}
                  onDragStart={reorder ? event => { event.dataTransfer.setData("text/plain", t.id); reorder.start(t.id); } : undefined}
                  onDragEnd={reorder?.end}
                  onDragOver={reorder ? event => event.preventDefault() : undefined}
                  onDrop={reorder ? event => { event.preventDefault(); event.stopPropagation(); reorder.drop(t.id); } : undefined}
                  key={t.id}
                  className="hover:bg-[var(--bg-hover)] transition-colors"
                >
                  <td className="px-3 py-3">
                    <button
                      type="button"
                      disabled={!canComplete}
                      onClick={() => onToggleComplete(t)}
                      title={
                        t.status === "completed"
                          ? "بازگشت به در حال انجام"
                          : "تکمیل با یک کلیک"
                      }
                      className="text-[var(--ink-muted)] hover:text-emerald-600 disabled:opacity-40 cursor-pointer disabled:cursor-default"
                    >
                      {t.status === "completed" ? (
                        <CheckCircle2
                          className="h-4 w-4 text-emerald-600"
                          strokeWidth={1.75}
                        />
                      ) : (
                        <Circle className="h-4 w-4" strokeWidth={1.75} />
                      )}
                    </button>
                  </td>

                  <td className="px-3 py-3 max-w-md">
                    <button
                      type="button"
                      onClick={() => onSelectTask(t.id)}
                      className="text-right group cursor-pointer block w-full"
                    >
                      <div
                        className={`font-semibold group-hover:text-[var(--accent)] transition-colors ${
                          t.status === "completed"
                            ? "line-through text-[var(--ink-muted)]"
                            : "text-[var(--ink-primary)]"
                        }`}
                      >
                        {t.title}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        {t.tags.map((tg) => (
                          <span
                            key={tg.id}
                            className="inline-flex items-center gap-1 rounded-md bg-[var(--bg-recessed)] px-1.5 py-0.5 text-[10px] text-[var(--ink-muted)]"
                          >
                            <span
                              className="h-1.5 w-1.5 rounded-full"
                              style={{ backgroundColor: tg.color }}
                            />
                            {tg.name}
                          </span>
                        ))}
                        {t.subtasksTotal > 0 && (
                          <span className="inline-flex items-center gap-1 text-[10px] text-[var(--ink-muted)] tabular-nums">
                            <ListChecks className="h-3 w-3" strokeWidth={1.75} />
                            {toPersianDigits(t.subtasksDone)}/{toPersianDigits(t.subtasksTotal)}
                          </span>
                        )}
                        {t.status === "blocked" && (
                          <span className="inline-flex items-center gap-1 text-[10px] text-rose-600 dark:text-rose-400">
                            <Link2 className="h-3 w-3" strokeWidth={1.75} />
                            {t.blockedByTaskTitle ?? "مانع بیرونی"}
                          </span>
                        )}
                        {v2Meta?.roleTitle && (
                          <span className="inline-flex items-center rounded-md bg-[var(--accent-soft)]/60 px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent)]">
                            نقش: {v2Meta.roleTitle}
                          </span>
                        )}
                        {v2Meta?.hasPendingRequest && (
                          <span className="inline-flex items-center gap-1 text-[10px] text-amber-700 dark:text-amber-300">
                            <PauseCircle className="h-3 w-3" strokeWidth={1.75} />
                            دارای درخواست باز
                          </span>
                        )}
                        {!v2Meta && t.status === "pause_requested" && (
                          <span className="inline-flex items-center gap-1 text-[10px] text-amber-700 dark:text-amber-300">
                            <PauseCircle className="h-3 w-3" strokeWidth={1.75} />
                            در انتظار بررسی
                          </span>
                        )}
                      </div>
                    </button>
                    {taskExtras?.(t.id)}
                  </td>

                  <td className="px-3 py-3 whitespace-nowrap">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: t.bitColor }}
                      />
                      {t.bitName}
                    </span>
                  </td>

                  <td className="px-3 py-3 whitespace-nowrap">
                    {canEditBit ? (
                      <select
                        aria-label={`تغییر مسئول ${t.title}`}
                        value={t.assigneeId ?? ""}
                        onChange={(e) =>
                          onInlineAssign(t.id, e.target.value || null)
                        }
                        className="h-7 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-xs outline-none focus:border-[var(--accent)] cursor-pointer"
                      >
                        <option value="">بدون مسئول</option>
                        {memberOptions.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.fullName}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="text-[var(--ink-muted)]">
                        {t.assigneeName ?? "بدون مسئول"}
                      </span>
                    )}
                  </td>

                  <td className="px-3 py-3 whitespace-nowrap">
                    <Badge className={v2Meta ? v2Meta.pillClass : statusMeta.pillClass}>
                      {v2Meta ? v2Meta.label : statusMeta.shortLabel}
                    </Badge>
                  </td>

                  <td className="px-3 py-3 whitespace-nowrap">
                    <Badge className={prioMeta.pillClass}>{prioMeta.label}</Badge>
                  </td>

                  <td className="px-3 py-3 whitespace-nowrap tabular-nums">
                    {t.relativeDeadline.isOverdue ? (
                      <Badge className="bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800">
                        عقب‌افتاده · {t.relativeDeadline.label}
                      </Badge>
                    ) : (
                      <span
                        className={
                          t.relativeDeadline.tone === "soon"
                            ? "font-semibold text-amber-700 dark:text-amber-300"
                            : "text-[var(--ink-muted)]"
                        }
                      >
                        {t.relativeDeadline.label}
                      </span>
                    )}
                  </td>
                  {taskAction && <td className="px-2">{taskAction(t.id)}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}