"use client";

import React from "react";
import Link from "next/link";
import { AlertCircle, ArrowUpLeft, CheckCircle2, Link2, PauseCircle } from "lucide-react";
import type { HydratedTask } from "@/lib/task-queries";
import { TASK_STATUS_META, getCategoryLabel } from "@/lib/constants";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export function ActionRadar({
  tasks,
  onOpenTask,
  onQuickResumeUnblocked,
}: {
  tasks: HydratedTask[];
  onOpenTask: (taskId: string) => void;
  onQuickResumeUnblocked: (taskId: string) => Promise<void>;
}) {
  return (
    <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
      <div className="flex items-center justify-between gap-2 mb-4">
        <div>
          <h2 className="text-sm font-bold text-[var(--ink-primary)]">
            صف توجه فوری
          </h2>
          <p className="text-xs text-[var(--ink-muted)] mt-0.5">
            مواردی که همین الان نیاز به تصمیم‌گیری، رفع مانع یا پیگیری ددلاین دارند
          </p>
        </div>
        <Link
          href="/tasks"
          className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
        >
          <span>همه تسک‌ها</span>
          <ArrowUpLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
        </Link>
      </div>

      {tasks.length === 0 ? (
        <div className="flex items-center gap-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 px-4 py-3.5 text-xs text-emerald-800 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>همه تسک‌های فوری تحت کنترل هستند و گلوگاه باز یا تأخیر بحرانی وجود ندارد.</span>
        </div>
      ) : (
        <div className="divide-y divide-[var(--border-hairline)]">
          {tasks.map((t) => {
            const statusMeta = TASK_STATUS_META[t.status];
            return (
              <div
                key={t.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
              >
                <button
                  type="button"
                  onClick={() => onOpenTask(t.id)}
                  className="flex-1 text-right min-w-0 group cursor-pointer"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="h-2 w-2 rounded-full shrink-0"
                      style={{ backgroundColor: t.bitColor }}
                    />
                    <span className="text-xs font-semibold text-[var(--ink-primary)] group-hover:text-[var(--accent)] transition-colors truncate">
                      {t.title}
                    </span>
                    <Badge className={statusMeta.pillClass}>
                      {statusMeta.shortLabel}
                    </Badge>
                    {t.relativeDeadline.isOverdue && (
                      <Badge className="bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800 tabular-nums">
                        عقب‌افتاده · {t.relativeDeadline.label}
                      </Badge>
                    )}
                  </div>

                  <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-[var(--ink-muted)]">
                    <span>{t.bitName}</span>
                    <span>مسئول: {t.assigneeName ?? "بدون مسئول"}</span>
                    {t.status === "pause_requested" && t.pauseReason && (
                      <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300 truncate max-w-md">
                        <PauseCircle className="h-3 w-3 shrink-0" strokeWidth={1.75} />
                        {getCategoryLabel("pause", t.pauseCategory)}: {t.pauseReason}
                      </span>
                    )}
                    {t.status === "blocked" && (
                      <span className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-300 truncate max-w-md">
                        {t.blockedByTaskTitle ? (
                          <>
                            <Link2 className="h-3 w-3 shrink-0" strokeWidth={1.75} />
                            منتظر: {t.blockedByTaskTitle}
                          </>
                        ) : (
                          <>
                            <AlertCircle className="h-3 w-3 shrink-0" strokeWidth={1.75} />
                            {t.blockReason}
                          </>
                        )}
                      </span>
                    )}
                  </div>
                </button>

                <div className="flex items-center gap-2 shrink-0">
                  {t.blockingCleared && (
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => onQuickResumeUnblocked(t.id)}
                      className="bg-emerald-600 hover:bg-emerald-700"
                    >
                      مانع برطرف شد — ادامه کار
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => onOpenTask(t.id)}
                  >
                    بررسی
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
