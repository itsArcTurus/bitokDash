"use client";

import React, { useEffect, useState } from "react";
import { Drawer } from "@/components/ui/drawer";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { TASK_STATUS_META } from "@/lib/constants";
import type { HydratedTask } from "@/lib/task-queries";
import type { DrilldownFilter } from "./kpi-pulse-strip";
import { useApp } from "@/components/providers/app-context";

export function DrilldownDrawer({
  filter,
  onClose,
  onOpenTask,
}: {
  filter: DrilldownFilter | null;
  onClose: () => void;
  onOpenTask: (taskId: string) => void;
}) {
  const { selectedTermId } = useApp();
  const [tasks, setTasks] = useState<HydratedTask[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!filter) return;
    setLoading(true);
    const params = new URLSearchParams({ kind: filter.kind });
    if (filter.value) params.set("value", filter.value);
    if (selectedTermId) params.set("termId", selectedTermId);

    fetch(`/api/analytics/drilldown?${params.toString()}`, {
      cache: "no-store",
    })
      .then((r) => (r.ok ? r.json() : { tasks: [] }))
      .then((d) => setTasks(d.tasks ?? []))
      .finally(() => setLoading(false));
  }, [filter, selectedTermId]);

  return (
    <Drawer
      open={Boolean(filter)}
      onClose={onClose}
      title={filter?.title ?? "جزئیات"}
      subtitle={filter?.subtitle}
    >
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-16 rounded-xl" />
          ))}
        </div>
      ) : tasks.length === 0 ? (
        <div className="py-12 text-center text-xs text-[var(--ink-muted)]">
          هیچ تسکی در این دسته‌بندی وجود ندارد.
        </div>
      ) : (
        <div className="space-y-2.5">
          {tasks.map((t) => {
            const meta = TASK_STATUS_META[t.status];
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onOpenTask(t.id)}
                className="block w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 text-right hover:border-[var(--accent)] transition-colors cursor-pointer"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: t.bitColor }}
                    />
                    <span className="text-xs font-semibold text-[var(--ink-primary)] truncate">
                      {t.title}
                    </span>
                  </div>
                  <Badge className={meta.pillClass}>{meta.shortLabel}</Badge>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-[var(--ink-muted)]">
                  <span>{t.bitName}</span>
                  <span>مسئول: {t.assigneeName ?? "بدون مسئول"}</span>
                  <span
                    className={`tabular-nums ${
                      t.relativeDeadline.isOverdue
                        ? "text-rose-600 dark:text-rose-400 font-semibold"
                        : ""
                    }`}
                  >
                    {t.relativeDeadline.label}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </Drawer>
  );
}
