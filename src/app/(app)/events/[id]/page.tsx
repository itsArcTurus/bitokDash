"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { motion } from "motion/react";
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  GitBranch,
  Link2,
  ListChecks,
  Plus,
  X,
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

  const [prereqId, setPrereqId] = useState("");
  const [dependentId, setDependentId] = useState("");
  const [mutatingEdge, setMutatingEdge] = useState(false);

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

  const taskTitleMap = useMemo(() => {
    const map = new Map<string, string>();
    if (!data) return map;
    for (const n of data.analysis.nodes) map.set(n.id, n.title);
    for (const t of data.availableTasks) {
      if (!map.has(t.id)) map.set(t.id, t.title);
    }
    return map;
  }, [data]);

  const handleAddDependency = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventId || !prereqId || !dependentId) {
      showToast("لطفاً هر دو تسک پیش‌نیاز و وابسته را انتخاب کنید.", "error");
      return;
    }
    if (prereqId === dependentId) {
      showToast("تسک نمی‌تواند به خودش وابسته باشد.", "error");
      return;
    }

    setMutatingEdge(true);
    try {
      const res = await fetch(`/api/events/${eventId}/dependencies`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          taskId: dependentId,
          dependsOnTaskId: prereqId,
          action: "add",
          termId: selectedTermId,
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        showToast(payload.error || "خطا در افزودن وابستگی.", "error");
        return;
      }
      setData(payload);
      setPrereqId("");
      setDependentId("");
      showToast("وابستگی با موفقیت به مسیر بحرانی اضافه شد.", "success");
      ignoreNextSyncRef.current = true;
      window.dispatchEvent(new Event("bitok:data-changed"));
    } finally {
      setMutatingEdge(false);
    }
  };

  const handleRemoveDependency = async (
    dependsOnTaskId: string,
    taskId: string
  ) => {
    if (!eventId) return;
    setMutatingEdge(true);
    try {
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
      showToast("وابستگی حذف شد و سلامت رویداد به‌روز گردید.", "info");
      ignoreNextSyncRef.current = true;
      window.dispatchEvent(new Event("bitok:data-changed"));
    } finally {
      setMutatingEdge(false);
    }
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

  const { analysis, archifyWorkflow, availableTasks } = data;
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
      />

      {/* Interactive Dependency Builder (Manager-only: Secretary or Coordinator) */}
      {isManager && (
        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Link2 className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.75} />
              <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                مدیریت زنجیره وابستگی تسک‌ها
              </h2>
            </div>
            <span className="text-[11px] text-[var(--ink-muted)] tabular-nums">
              {toPersianDigits(analysis.edges.length)} وابستگی فعال در این رویداد
            </span>
          </div>

          <form
            onSubmit={handleAddDependency}
            className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5"
          >
            <div className="md:col-span-5">
              <label className="block text-[11px] font-medium text-[var(--ink-muted)] mb-1">
                تسک پیش‌نیاز (باید ابتدا انجام شود)
              </label>
              <select
                value={prereqId}
                onChange={(e) => setPrereqId(e.target.value)}
                disabled={availableTasks.length < 2 || mutatingEdge}
                className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs outline-none focus:border-[var(--accent)]"
              >
                <option value="">انتخاب تسک پیش‌نیاز...</option>
                {availableTasks
                  .filter((t) => t.id !== dependentId)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      [{t.bitName}] {t.title}
                    </option>
                  ))}
              </select>
            </div>

            <div className="hidden md:flex md:col-span-1 items-center justify-center h-9 text-[var(--ink-muted)]">
              <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
            </div>

            <div className="md:col-span-4">
              <label className="block text-[11px] font-medium text-[var(--ink-muted)] mb-1">
                تسک وابسته (پس از پیش‌نیاز)
              </label>
              <select
                value={dependentId}
                onChange={(e) => setDependentId(e.target.value)}
                disabled={availableTasks.length < 2 || mutatingEdge}
                className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs outline-none focus:border-[var(--accent)]"
              >
                <option value="">انتخاب تسک وابسته...</option>
                {availableTasks
                  .filter((t) => t.id !== prereqId)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      [{t.bitName}] {t.title}
                    </option>
                  ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <Button
                type="submit"
                size="md"
                loading={mutatingEdge}
                disabled={!prereqId || !dependentId}
                className="w-full"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>افزودن وابستگی</span>
              </Button>
            </div>
          </form>

          {analysis.edges.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {analysis.edges.map((edge) => {
                const fromTitle = taskTitleMap.get(edge.from) ?? edge.from;
                const toTitle = taskTitleMap.get(edge.to) ?? edge.to;
                return (
                  <div
                    key={edge.id}
                    className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs ${
                      edge.isCritical
                        ? "border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--ink-primary)]"
                        : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-primary)]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setFocusedTaskId(edge.from)}
                      className="font-medium truncate max-w-[150px] hover:text-[var(--accent)] cursor-pointer"
                      title={fromTitle}
                    >
                      {fromTitle}
                    </button>
                    <ArrowLeft
                      className="h-3 w-3 shrink-0 text-[var(--ink-muted)]"
                      strokeWidth={1.75}
                    />
                    <button
                      type="button"
                      onClick={() => setFocusedTaskId(edge.to)}
                      className="font-medium truncate max-w-[150px] hover:text-[var(--accent)] cursor-pointer"
                      title={toTitle}
                    >
                      {toTitle}
                    </button>
                    <button
                      type="button"
                      disabled={mutatingEdge}
                      onClick={() => handleRemoveDependency(edge.from, edge.to)}
                      aria-label={`حذف وابستگی ${fromTitle} به ${toTitle}`}
                      className="rounded-full p-0.5 text-[var(--ink-muted)] hover:bg-rose-500/15 hover:text-rose-600 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <X className="h-3 w-3" strokeWidth={2} />
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-[var(--ink-muted)]">
              هنوز هیچ وابستگی بین تسک‌های این رویداد تعریف نشده است؛ از فرم بالا پیش‌نیازها را متصل کنید.
            </p>
          )}
        </section>
      )}

      <TaskDetailDrawer
        taskId={focusedTaskId}
        onClose={() => setFocusedTaskId(null)}
        onChanged={loadData}
        onSelectTask={setFocusedTaskId}
      />
    </div>
  );
}
