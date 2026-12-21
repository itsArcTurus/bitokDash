"use client";

import React, { useState } from "react";
import {
  DndContext,
  PointerSensor,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { useApp } from "@/components/providers/app-context";
import {
  PRIORITY_META,
  TASK_STATUSES,
  TASK_STATUS_META,
  type TaskPriority,
  type TaskStatus,
} from "@/lib/constants";
import { toPersianDigits } from "@/lib/jalali";
import type { HydratedTask } from "@/lib/task-queries";
import { KanbanCard } from "./kanban-card";

type GroupByMode = "status" | "bit" | "priority";

function KanbanColumn({
  id,
  title,
  dotColor,
  count,
  children,
}: {
  id: string;
  title: string;
  dotColor: string;
  count: number;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id });

  return (
    <div
      ref={setNodeRef}
      className={`flex flex-col rounded-2xl border p-3 min-w-[235px] flex-1 transition-colors ${
        isOver
          ? "border-[var(--accent)] bg-[var(--accent-soft)]/30"
          : "border-[var(--border-hairline)] bg-[var(--bg-recessed)]/65"
      }`}
    >
      <div className="flex items-center justify-between gap-2 px-1 pb-3">
        <div className="flex items-center gap-2">
          <span
            className="h-2.5 w-2.5 rounded-full shrink-0"
            style={{ backgroundColor: dotColor }}
          />
          <h3 className="text-xs font-bold text-[var(--ink-primary)]">{title}</h3>
        </div>
        <span className="rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] px-2 py-0.5 text-[11px] font-semibold tabular-nums text-[var(--ink-muted)]">
          {toPersianDigits(count)}
        </span>
      </div>
      <div className="space-y-2.5 flex-1 min-h-[160px]">{children}</div>
    </div>
  );
}

export function KanbanBoard({
  tasks,
  onSelectTask,
  onDropTransition,
  onQuickComplete,
  v2Columns,
  canDragTaskOverride,
  onDropV2Status,
  reorder,
  taskExtras,
  taskAction,
}: {
  tasks: HydratedTask[];
  onSelectTask: (id: string) => void;
  onDropTransition: (task: HydratedTask, targetStatus: TaskStatus) => void;
  onQuickComplete: (task: HydratedTask) => void;
  v2Columns?: Array<{ id: string; title: string; dotColor: string; items: HydratedTask[] }>;
  canDragTaskOverride?: (task: HydratedTask) => boolean;
  taskExtras?: (taskId: string) => React.ReactNode;
  taskAction?: (taskId: string) => React.ReactNode;
  reorder?: { start: (id: string) => void; end: () => void; drop: (id: string) => void };
  onDropV2Status?: (task: HydratedTask, targetStatus: string) => void;
}) {
  const { me } = useApp();
  const [groupBy, setGroupBy] = useState<GroupByMode>("status");

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } })
  );

  const canDragTask = (t: HydratedTask) => {
    if (canDragTaskOverride) return canDragTaskOverride(t);
    if (!me) return false;
    if (
      me.permissions.isSecretary ||
      me.permissions.coordinatedBitIds.includes(t.bitId)
    ) {
      return true;
    }
    return t.assigneeId === me.user.id;
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || groupBy !== "status") return;

    const task = tasks.find((t) => t.id === active.id);
    if (!task) return;
    if (onDropV2Status) {
      onDropV2Status(task, String(over.id));
      return;
    }
    const targetStatus = over.id as TaskStatus;
    if (task.status === targetStatus) return;

    onDropTransition(task, targetStatus);
  };

  const columns =
    groupBy === "status"
      ? v2Columns ??
        TASK_STATUSES.map((st) => ({
          id: st,
          title: TASK_STATUS_META[st].label,
          dotColor: TASK_STATUS_META[st].dotColor,
          items: tasks.filter((t) => t.status === st),
        }))
      : groupBy === "bit"
        ? (me?.bits ?? []).map((b) => ({
            id: b.id,
            title: b.name,
            dotColor: b.color,
            items: tasks.filter((t) => t.bitId === b.id),
          }))
        : (["high", "normal", "low"] as TaskPriority[]).map((p) => ({
            id: p,
            title: `اولویت ${PRIORITY_META[p].label}`,
            dotColor:
              p === "high" ? "#EA580C" : p === "normal" ? "#254EDB" : "#64748B",
            items: tasks.filter((t) => t.priority === p),
          }));

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-[var(--ink-muted)]">
          {groupBy === "status"
            ? "کارت‌ها را بین ستون‌ها بکشید؛ برای توقف، وقفه یا لغو پنجره ثبت دلیل باز می‌شود."
            : "نمای گروه‌بندی‌شده (برای تغییر وضعیت با کشیدن، حالت «بر اساس وضعیت» را انتخاب کنید)."}
        </span>
        <select
          aria-label="گروه‌بندی کانبان"
          value={groupBy}
          onChange={(e) => setGroupBy(e.target.value as GroupByMode)}
          className="h-8 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs outline-none"
        >
          <option value="status">گروه‌بندی: بر اساس وضعیت (۵ ستون)</option>
          <option value="bit">گروه‌بندی: بر اساس بیت</option>
          <option value="priority">گروه‌بندی: بر اساس اولویت</option>
        </select>
      </div>

      <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
        <div className="flex gap-3.5 overflow-x-auto pb-3">
          {columns.map((col) => (
            <KanbanColumn
              key={col.id}
              id={col.id}
              title={col.title}
              dotColor={col.dotColor}
              count={col.items.length}
            >
              {col.items.map((t) => (
                <div key={t.id} onDragOver={reorder ? event => event.preventDefault() : undefined}
                  onDrop={reorder ? event => { event.preventDefault(); event.stopPropagation(); reorder.drop(t.id); } : undefined}>
                  {reorder && <button type="button" draggable title="کشیدن برای تغییر ترتیب یا تیم"
                    aria-label="کشیدن برای تغییر ترتیب یا تیم" className="cursor-grab px-2 text-xs text-[var(--ink-muted)]"
                    onDragStart={event => { event.dataTransfer.setData("text/plain", t.id); reorder.start(t.id); }}
                    onDragEnd={reorder.end}>⠿</button>}
                {taskAction && <div className="float-left">{taskAction(t.id)}</div>}
                <KanbanCard
                  task={t}
                  canDrag={groupBy === "status" && canDragTask(t)}
                  onSelect={onSelectTask}
                  onQuickComplete={onQuickComplete}
                />
                {taskExtras?.(t.id)}
                </div>
              ))}
            </KanbanColumn>
          ))}
        </div>
      </DndContext>
    </div>
  );
}
