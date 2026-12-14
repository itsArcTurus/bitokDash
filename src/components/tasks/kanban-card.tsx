"use client";

import React from "react";
import { useDraggable } from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import {
  CheckCircle2,
  GripVertical,
  Link2,
  ListChecks,
  MessageSquare,
  PauseCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { PRIORITY_META } from "@/lib/constants";
import { toPersianDigits } from "@/lib/jalali";
import type { HydratedTask } from "@/lib/task-queries";

export function KanbanCard({
  task,
  canDrag,
  onSelect,
  onQuickComplete,
}: {
  task: HydratedTask;
  canDrag: boolean;
  onSelect: (id: string) => void;
  onQuickComplete: (task: HydratedTask) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({
      id: task.id,
      disabled: !canDrag,
      data: { task },
    });

  const style = transform
    ? { transform: CSS.Translate.toString(transform) }
    : undefined;

  const prio = PRIORITY_META[task.priority];

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`group rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 text-right transition-shadow ${
        isDragging
          ? "opacity-90 shadow-xl ring-2 ring-[var(--accent)] rotate-1 z-30"
          : "hover:border-[var(--border-strong)] shadow-xs"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <button
          type="button"
          onClick={() => onSelect(task.id)}
          className="flex-1 text-right cursor-pointer"
        >
          <div className="flex items-center gap-1.5 mb-1.5">
            <span
              className="h-2 w-2 rounded-full shrink-0"
              style={{ backgroundColor: task.bitColor }}
            />
            <span className="text-[11px] font-medium text-[var(--ink-muted)] truncate">
              {task.bitName}
            </span>
          </div>
          <div
            className={`text-xs font-semibold leading-5 group-hover:text-[var(--accent)] transition-colors ${
              task.status === "completed"
                ? "line-through text-[var(--ink-muted)]"
                : "text-[var(--ink-primary)]"
            }`}
          >
            {task.title}
          </div>
        </button>

        {canDrag && (
          <button
            type="button"
            {...listeners}
            {...attributes}
            aria-label="جابجایی کارت"
            className="p-1 text-[var(--ink-subtle)] hover:text-[var(--ink-primary)] cursor-grab active:cursor-grabbing"
          >
            <GripVertical className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>
        )}
      </div>

      {task.tags.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {task.tags.slice(0, 2).map((tg) => (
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
        </div>
      )}

      {task.status === "blocked" && (
        <div className="mt-2 rounded-lg bg-rose-50/70 dark:bg-rose-950/40 px-2 py-1 text-[10px] text-rose-700 dark:text-rose-300 flex items-center gap-1 truncate">
          <Link2 className="h-3 w-3 shrink-0" strokeWidth={1.75} />
          <span className="truncate">
            {task.blockedByTaskTitle ?? task.blockReason}
          </span>
        </div>
      )}

      {task.status === "pause_requested" && task.pauseReason && (
        <div className="mt-2 rounded-lg bg-amber-50/70 dark:bg-amber-950/40 px-2 py-1 text-[10px] text-amber-800 dark:text-amber-300 flex items-center gap-1 truncate">
          <PauseCircle className="h-3 w-3 shrink-0" strokeWidth={1.75} />
          <span className="truncate">{task.pauseReason}</span>
        </div>
      )}

      <div className="mt-3 flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-hairline)]">
        <div className="flex items-center gap-2 min-w-0">
          {task.assigneeName ? (
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[9px] font-bold text-white"
                style={{ backgroundColor: task.assigneeAvatarColor ?? "#254EDB" }}
              >
                {task.assigneeName.slice(0, 1)}
              </span>
              <span className="text-[11px] text-[var(--ink-muted)] truncate max-w-[85px]">
                {task.assigneeName}
              </span>
            </div>
          ) : (
            <span className="text-[10px] text-[var(--ink-subtle)]">بدون مسئول</span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {task.subtasksTotal > 0 && (
            <span className="inline-flex items-center gap-0.5 text-[10px] text-[var(--ink-muted)] tabular-nums">
              <ListChecks className="h-3 w-3" strokeWidth={1.75} />
              {toPersianDigits(task.subtasksDone)}/{toPersianDigits(task.subtasksTotal)}
            </span>
          )}
          {task.commentsCount > 0 && (
            <span className="inline-flex items-center gap-0.5 text-[10px] text-[var(--ink-muted)] tabular-nums">
              <MessageSquare className="h-3 w-3" strokeWidth={1.75} />
              {toPersianDigits(task.commentsCount)}
            </span>
          )}
          <Badge className={prio.pillClass}>{prio.label}</Badge>
          {task.status !== "completed" && canDrag && (
            <button
              type="button"
              onClick={() => onQuickComplete(task)}
              title="تکمیل سریع"
              className="text-[var(--ink-subtle)] hover:text-emerald-600 cursor-pointer"
            >
              <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          )}
        </div>
      </div>

      {task.deadline && task.status !== "completed" && task.status !== "cancelled" && (
        <div
          className={`mt-1.5 text-[10px] tabular-nums ${
            task.relativeDeadline.isOverdue
              ? "font-bold text-rose-600 dark:text-rose-400"
              : task.relativeDeadline.tone === "soon"
                ? "font-semibold text-amber-700 dark:text-amber-300"
                : "text-[var(--ink-subtle)]"
          }`}
        >
          {task.relativeDeadline.isOverdue
            ? `عقب‌افتاده · ${task.relativeDeadline.label}`
            : `ددلاین: ${task.relativeDeadline.label}`}
        </div>
      )}
    </div>
  );
}
