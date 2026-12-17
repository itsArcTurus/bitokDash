"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { motion } from "motion/react";
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  GitBranch,
  ListChecks,
} from "lucide-react";
import { useApp } from "@/components/providers/app-context";
import { CriticalPathGraph } from "@/components/events/critical-path-graph";
import { TaskDetailDrawer } from "@/components/tasks/task-detail-drawer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import type { TaskStatus } from "@/lib/constants";
import type { EventCriticalPathResult } from "@/lib/critical-path";
import {
  formatJalali,
  formatRelativeJalali,
  toPersianDigits,
} from "@/lib/jalali";

interface AvailableTaskOption {
  id: string;
  title: string;
  bitName: string;
  status: TaskStatus;
}

interface CriticalPathApiPayload {
  analysis: EventCriticalPathResult;
  archifyWorkflow: Record<string, unknown>;
  availableTasks: AvailableTaskOption[];
}

const HEALTH_PILL_META = {
  healthy: {
    pillClass:
      "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70",
    ringStroke: "#059669",
    iconColor: "text-emerald-600 dark:text-emerald-400",
  },
  at_risk: {
    pillClass:
      "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70",
    ringStroke: "#d97706",
    iconColor: "text-amber-600 dark:text-amber-400",
  },
  critical: {
    pillClass:
      "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/70",
    ringStroke: "#e11d48",
    iconColor: "text-rose-600 dark:text-rose-400",
  },
} as const;

export default function EventCriticalPathPage() {
  const params = useParams<{ id: string }>();
  const eventId = params?.id;
  const { me, selectedTermId } = useApp();
  const { showToast } = useToast();

  const [data, setData] = useState<CriticalPathApiPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFoundError, setNotFoundError] = useState<string | null>(null);
  const [focusedTaskId, setFocusedTaskId] = useState<string | null>(null);

  const ignoreNextSyncRef = useRef(false);

  const loadData = useCallback(async () => {
    if (!eventId) return;
    try {
      const qs = selectedTermId
        ? `?termId=${encodeURIComponent(selectedTermId)}`
        : "";
      const res = await fetch(`/api/events/${eventId}/critical-path${qs}`, {
        cache: "no-store",
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setNotFoundError(err.error || "رویداد یافت نشد.");
        setData(null);
        return;
      }
      const payload: CriticalPathApiPayload = await res.json();
      setData(payload);
      setNotFoundError(null);
    } finally {
      setLoading(false);
    }
  }, [eventId, selectedTermId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const onDataChanged = () => {
      if (ignoreNextSyncRef.current) {
        ignoreNextSyncRef.current = false;
        return;
      }
      loadData();
    };
    window.addEventListener("bitok:data-changed", onDataChanged);
    return () => window.removeEventListener("bitok:data-changed", onDataChanged);
  }, [loadData]);

  const isManager = Boolean(
    me?.permissions.isSecretary ||
      (me?.permissions.coordinatedBitIds.length ?? 0) > 0
  );

  const handleAddDependencyDirect = async (
    dependsOnTaskId: string,
    taskId: string
  ) => {
    if (!eventId) return;
    const res = await fetch(`/api/events/${eventId}/dependencies`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        taskId,
        dependsOnTaskId,
        action: "add",
        termId: selectedTermId,
      }),
    });
    const payload = await res.json();
    if (!res.ok) {
      showToast(payload.error || "خطا در ثبت پیش‌نیاز.", "error");
      return;
    }
    setData(payload);
    showToast("پیش‌نیاز ثبت شد.", "success");
    ignoreNextSyncRef.current = true;
    window.dispatchEvent(new Event("bitok:data-changed"));
  };

  const handleRemoveDependency = async (
    dependsOnTaskId: string,
    taskId: string
  ) => {
    if (!eventId) return;
    const res = await fetch(`/api/events/${eventId}/dependencies`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        taskId,
        dependsOnTaskId,
        action: "remove",
        termId: selectedTermId,
      }),
    });
    const payload = await res.json();
    if (!res.ok) {
      showToast(payload.error || "خطا در حذف وابستگی.", "error");
      return;
    }
    setData(payload);
    showToast("پیش‌نیاز حذف شد.", "info");
    ignoreNextSyncRef.current = true;
    window.dispatchEvent(new Event("bitok:data-changed"));
  };

  if (loading) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-8 w-56 rounded-lg" />
        <Skeleton className="h-36 rounded-2xl" />
        <Skeleton className="h-14 rounded-2xl" />
        <Skeleton className="h-[440px] rounded-2xl" />
      </div>
    );
  }

  if (!data || notFoundError) {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-1.5 text-xs text-[var(--ink-muted)]">
          <Link href="/dashboard" className="hover:text-[var(--ink-primary)]">
            داشبورد
          </Link>
          <ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
          <Link href="/tags" className="hover:text-[var(--ink-primary)]">
            رویدادها و تگ‌ها
          </Link>
        </div>
        <EmptyState
          icon={GitBranch}
          title={notFoundError || "رویداد یافت نشد"}
          description="ممکن است این رویداد حذف شده باشد یا در این انجمن دسترسی نداشته باشید."
          action={
            <Link href="/tags">
              <Button variant="secondary" size="sm">
                بازگشت به رویدادها و تگ‌ها
              </Button>
            </Link>
          }
        />
      </div>
    );
  }

  const { analysis, archifyWorkflow } = data;
  const { event, stats } = analysis;
  const healthMeta = HEALTH_PILL_META[analysis.healthStatus];

  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const dashOffset =
    circumference - (Math.max(0, Math.min(100, analysis.healthScore)) / 100) * circumference;

  return (
    <div className="space-y-6">
      {/* Breadcrumb */}
      <nav
        aria-label="مسیر صفحه"
        className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-muted)]"
      >
        <div className="flex items-center gap-1.5">
          <Link
            href="/dashboard"
            className="hover:text-[var(--ink-primary)] transition-colors"
          >
            داشبورد
          </Link>
          <ChevronLeft className="h-3.5 w-3.5 text-[var(--ink-subtle)]" strokeWidth={1.75} />
          <Link
            href="/tags"
            className="hover:text-[var(--ink-primary)] transition-colors"
          >
            رویدادها و تگ‌ها
          </Link>
          <ChevronLeft className="h-3.5 w-3.5 text-[var(--ink-subtle)]" strokeWidth={1.75} />
          <span className="font-semibold text-[var(--ink-primary)]">
            {event.name}
          </span>
        </div>

        <Link href={`/tasks?tagId=${event.id}`}>
          <Button size="sm" variant="outline">
            <ListChecks className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>لیست تسک‌های رویداد</span>
          </Button>
        </Link>
      </nav>

      {/* Event Header + Health Hero Card */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          {/* Event Identity */}
          <div className="space-y-2.5 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <span
                className="h-3.5 w-3.5 rounded-full shrink-0"
                style={{ backgroundColor: event.color }}
              />
              <h1 className="text-xl sm:text-2xl font-bold text-[var(--ink-primary)]">
                {event.name}
              </h1>
              <Badge className={healthMeta.pillClass}>
                <Activity className="h-3 w-3" strokeWidth={2} />
                <span>{analysis.healthLabel}</span>
              </Badge>
            </div>

            {event.description && (
              <p className="text-xs sm:text-sm text-[var(--ink-muted)] leading-6 max-w-2xl">
                {event.description}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--ink-muted)] tabular-nums pt-0.5">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5 text-[var(--ink-subtle)]" strokeWidth={1.75} />
                {event.targetDate ? (
                  <>
                    <span>تاریخ هدف: {formatJalali(event.targetDate, "long")}</span>
                    <span className="text-[var(--ink-subtle)]">
                      ({formatRelativeJalali(event.targetDate).label})
                    </span>
                  </>
                ) : (
                  <span>تاریخ هدف ثبت نشده است</span>
                )}
              </span>
              {analysis.nextCriticalTask && (
                <button
                  type="button"
                  onClick={() => setFocusedTaskId(analysis.nextCriticalTask!.id)}
                  className="inline-flex items-center gap-1.5 text-[var(--accent)] font-medium hover:underline cursor-pointer"
                >
                  <GitBranch className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>گلوگاه فعال: {analysis.nextCriticalTask.title}</span>
                </button>
              )}
            </div>
          </div>

          {/* Health Score Ring + 4 Mini Stats */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-4 lg:gap-5 border-t lg:border-t-0 lg:border-r border-[var(--border-hairline)] pt-4 lg:pt-0 lg:pr-6">
            <div className="flex items-center gap-3.5 shrink-0">
              <div className="relative h-20 w-20 flex items-center justify-center">
                <svg className="h-20 w-20 -rotate-90" viewBox="0 0 84 84">
                  <circle
                    cx="42"
                    cy="42"
                    r={radius}
                    fill="none"
                    stroke="var(--bg-recessed)"
                    strokeWidth="7"
                  />
                  <motion.circle
                    cx="42"
                    cy="42"
                    r={radius}
                    fill="none"
                    stroke={healthMeta.ringStroke}
                    strokeWidth="7"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    initial={{ strokeDashoffset: circumference }}
                    animate={{ strokeDashoffset: dashOffset }}
                    transition={{ duration: 0.65, ease: "easeOut" }}
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center tabular-nums">
                  <span className="text-lg font-extrabold text-[var(--ink-primary)] leading-none">
                    {toPersianDigits(analysis.healthScore)}٪
                  </span>
                  <span className="text-[10px] text-[var(--ink-muted)] mt-0.5">
                    سلامت
                  </span>
                </div>
              </div>
              <div className="sm:hidden">
                <div className="text-xs font-bold text-[var(--ink-primary)]">
                  شاخص سلامت رویداد
                </div>
                <div className="text-[11px] text-[var(--ink-muted)] mt-0.5">
                  وضعیت فعلی: {analysis.healthLabel}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 flex-1 tabular-nums">
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2.5">
                <div className="text-[11px] text-[var(--ink-muted)]">کل تسک‌ها</div>
                <div className="mt-1 text-base font-bold text-[var(--ink-primary)]">
                  {toPersianDigits(stats.total)}
                </div>
              </div>
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2.5">
                <div className="text-[11px] text-[var(--ink-muted)]">طول مسیر بحرانی</div>
                <div className="mt-1 text-base font-bold text-[var(--ink-primary)]">
                  {toPersianDigits(analysis.criticalPathIds.length)} گره
                </div>
              </div>
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2.5">
                <div className="text-[11px] text-[var(--ink-muted)]">مسدود روی مسیر بحرانی</div>
                <div
                  className={`mt-1 text-base font-bold ${
                    stats.criticalBlocked > 0
                      ? "text-rose-600 dark:text-rose-400"
                      : "text-[var(--ink-primary)]"
                  }`}
                >
                  {toPersianDigits(stats.criticalBlocked)}
                </div>
              </div>
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2.5">
                <div className="text-[11px] text-[var(--ink-muted)]">پیشرفت کل</div>
                <div className="mt-1 text-base font-bold text-[var(--ink-primary)]">
                  {toPersianDigits(analysis.progress)}٪
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Health Diagnostics Strip */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          {analysis.healthReasons.map((reason, idx) => {
            const Icon =
              analysis.healthStatus === "healthy"
                ? CheckCircle2
                : analysis.healthStatus === "at_risk"
                  ? AlertTriangle
                  : AlertOctagon;
            return (
              <div
                key={idx}
                className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs text-[var(--ink-primary)]"
              >
                <Icon
                  className={`h-3.5 w-3.5 shrink-0 ${healthMeta.iconColor}`}
                  strokeWidth={1.75}
                />
                <span>{reason}</span>
              </div>
            );
          })}
          {analysis.hasCycle && (
            <div className="inline-flex items-center gap-2 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 px-3 py-1.5 text-xs text-amber-800 dark:text-amber-200">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              <span>برخی یال‌های چرخه‌ای برای پایداری محاسبه به‌صورت خودکار نادیده گرفته شدند.</span>
            </div>
          )}
        </div>
      </section>

      {/* Centerpiece: Archify Critical Path Graph */}
      <CriticalPathGraph
        analysis={analysis}
        archifyWorkflow={archifyWorkflow}
        onOpenTask={setFocusedTaskId}
        canManageDeps={isManager}
        availableTasks={data.availableTasks}
        onAddDependency={handleAddDependencyDirect}
        onRemoveDependency={handleRemoveDependency}
      />

      <TaskDetailDrawer
        taskId={focusedTaskId}
        onClose={() => setFocusedTaskId(null)}
        onChanged={loadData}
        onSelectTask={setFocusedTaskId}
      />
    </div>
  );
}
