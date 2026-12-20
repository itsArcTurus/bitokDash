"use client";

import React, { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { AlertCircle, ArrowUpLeft, Inbox, Layers, User } from "lucide-react";
import { Drawer } from "@/components/ui/drawer";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { TASK_STATUS_META } from "@/lib/constants";
import { toPersianDigits } from "@/lib/jalali";
import type { HydratedTask } from "@/lib/task-queries";
import type { DrilldownFilter } from "./kpi-pulse-strip";

type DrilldownTask = HydratedTask & { href?: string };

export function DrilldownDrawer({
  filter,
  termId,
  onClose,
  onOpenTask,
  refreshTrigger = 0,
}: {
  filter: DrilldownFilter | null;
  termId: string | null;
  onClose: () => void;
  onOpenTask: (taskId: string, href?: string) => void;
  refreshTrigger?: number;
}) {
  const shouldReduceMotion = useReducedMotion();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tasks, setTasks] = useState<DrilldownTask[]>([]);

  useEffect(() => {
    if (!filter) {
      setTasks([]);
      setError(null);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError(null);

    const url = `/api/analytics/drilldown?kind=${encodeURIComponent(filter.kind)}&value=${encodeURIComponent(filter.value ?? "")}&termId=${encodeURIComponent(termId ?? "")}`;

    fetch(url, { cache: "no-store", signal: controller.signal })
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(json.error || "خطا در دریافت فهرست تسک‌ها.");
        }
        setTasks(Array.isArray(json.tasks) ? json.tasks : []);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(err instanceof Error ? err.message : "خطا در بارگذاری اطلاعات.");
        setTasks([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [filter, termId, refreshTrigger]);

  return (
    <Drawer
      open={Boolean(filter)}
      onClose={onClose}
      title={filter?.title ?? "جزئیات"}
      subtitle={filter?.subtitle}
      headerExtra={
        !loading && !error && filter ? (
          <span className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-recessed)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--ink-muted)] tabular-nums">
            {toPersianDigits(tasks.length)} تسک
          </span>
        ) : undefined
      }
    >
      {loading ? (
        <div className="space-y-2.5">
          {[1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-16 rounded-xl" />
          ))}
        </div>
      ) : error ? (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50/70 dark:bg-rose-950/30 px-4 py-3 text-xs text-rose-700 dark:text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>{error}</span>
        </div>
      ) : tasks.length === 0 ? (
        <EmptyState
          icon={Inbox}
          title="تسکی در این بخش یافت نشد"
          description="در حال حاضر هیچ تسکی با این معیار در دوره فعال وجود ندارد."
        />
      ) : (
        <div className="space-y-2">
          {tasks.map((task, idx) => {
            const statusMeta = TASK_STATUS_META[task.status];
            const reason =
              task.blockReason ||
              task.blockedByTaskTitle ||
              task.pauseReason ||
              task.cancelReason;

            return (
              <motion.button
                key={task.id}
                type="button"
                initial={shouldReduceMotion ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={
                  shouldReduceMotion
                    ? { duration: 0 }
                    : {
                        duration: 0.18,
                        delay: Math.min(idx * 0.025, 0.25),
                        ease: [0.23, 1, 0.32, 1],
                      }
                }
                onClick={() => onOpenTask(task.id, task.href)}
                className="group flex w-full items-center justify-between gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-3 text-right hover:border-[var(--accent)] hover:bg-[var(--bg-recessed)]/50 transition-colors cursor-pointer"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: task.bitColor }}
                    />
                    <span className="text-xs font-semibold text-[var(--ink-primary)] group-hover:text-[var(--accent)] transition-colors truncate">
                      {task.title}
                    </span>
                  </div>

                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--ink-muted)]">
                    <span className="inline-flex items-center gap-1">
                      <Layers className="h-3 w-3 text-[var(--ink-subtle)]" strokeWidth={1.75} />
                      <span>{task.bitName}</span>
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <User className="h-3 w-3 text-[var(--ink-subtle)]" strokeWidth={1.75} />
                      <span>{task.assigneeName ?? "بدون مسئول"}</span>
                    </span>
                    {reason && (
                      <span className="truncate max-w-[220px] text-amber-600 dark:text-amber-400">
                        {reason}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <Badge className={statusMeta.pillClass}>
                    {statusMeta.shortLabel}
                  </Badge>
                  <span
                    className={`text-[11px] tabular-nums whitespace-nowrap ${
                      task.relativeDeadline.isOverdue
                        ? "font-bold text-rose-600 dark:text-rose-400"
                        : "text-[var(--ink-muted)]"
                    }`}
                  >
                    {task.relativeDeadline.label}
                  </span>
                  <ArrowUpLeft
                    className="h-3.5 w-3.5 text-[var(--ink-subtle)] group-hover:text-[var(--accent)] transition-colors"
                    strokeWidth={1.75}
                  />
                </div>
              </motion.button>
            );
          })}
        </div>
      )}
    </Drawer>
  );
}
