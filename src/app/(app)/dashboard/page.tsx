"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import {
  AlertTriangle,
  ArrowUpLeft,
  CheckCircle2,
  Clock,
  Home,
  Layers,
  RefreshCw,
} from "lucide-react";
import { useApp } from "@/components/providers/app-context";
import { Button } from "@/components/ui/button";
import { DashboardSkeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { AnimatedNumber } from "@/components/dashboard/animated-number";
import { DrilldownDrawer } from "@/components/dashboard/drilldown-drawer";
import { PowerBiDrilldown } from "@/components/dashboard/powerbi-drilldown";
import { VelocityChart, type VelocityPoint } from "@/components/dashboard/velocity-chart";
import {
  EventProgressChart,
  type EventItem,
} from "@/components/dashboard/event-progress-chart";
import { BottleneckChart } from "@/components/dashboard/bottleneck-chart";
import { WorkloadChart } from "@/components/dashboard/workload-chart";
import { ActivityHeatmap } from "@/components/dashboard/activity-heatmap";
import { BitHealthCard, type BitHealthItem } from "@/components/dashboard/bit-health-card";
import type { DrilldownFilter } from "@/components/dashboard/kpi-pulse-strip";
import { TaskDetailDrawer } from "@/components/tasks/task-detail-drawer";
import { toPersianDigits } from "@/lib/jalali";
import type { MemberWorkloadRow } from "@/lib/workload-analytics";
import type { PowerBiTree } from "@/app/api/analytics/powerbi/route";

interface DashboardResponse {
  roleView:
    | "secretary"
    | "coordinator"
    | "bit_member"
    | "mentor"
    | "association_member";
  generatedAt: string;
  kpis: {
    total: number;
    open: number;
    completed: number;
    overdue: number;
    attentionNeeded: number;
    pauseRequested: number;
    blocked: number;
    completionRate: number;
  };
  powerBi: PowerBiTree;
  velocity: VelocityPoint[];
  bottlenecks: {
    breakdown: Array<{
      key: string;
      label: string;
      kind: "block" | "pause" | "cancel";
      count: number;
    }>;
    topBlockingTasks: Array<{
      id: string;
      title: string;
      bitName: string;
      bitColor: string;
      status: string;
      dependentsCount: number;
      assigneeName: string | null;
    }>;
  };
  events: EventItem[];
  heatmap: Array<{
    dateKey: string;
    jalaliLabel: string;
    created: number;
    completed: number;
    total: number;
  }>;
  bitHealth: BitHealthItem[];
  workload: {
    scope: "association" | "bits";
    rows: MemberWorkloadRow[];
  } | null;
}

const LIVE_POLL_INTERVAL_MS = 30_000;

function formatTimePersian(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  const ss = String(date.getSeconds()).padStart(2, "0");
  return toPersianDigits(`${hh}:${mm}:${ss}`);
}

export default function LivingDashboardPage() {
  const { selectedTermId } = useApp();
  const { showToast } = useToast();
  const shouldReduceMotion = useReducedMotion();

  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [liveEnabled, setLiveEnabled] = useState(true);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [drilldownFilter, setDrilldownFilter] = useState<DrilldownFilter | null>(null);
  const [focusedTaskId, setFocusedTaskId] = useState<string | null>(null);

  const loadDashboard = useCallback(
    async (opts?: { manual?: boolean; silent?: boolean }) => {
      const termQuery = selectedTermId ? encodeURIComponent(selectedTermId) : "";
      if (opts?.manual) {
        setRefreshing(true);
      } else if (!opts?.silent) {
        setRefreshing(true);
      }

      try {
        const res = await fetch(`/api/dashboard?termId=${termQuery}`, {
          cache: "no-store",
        });
        if (!res.ok) {
          if (opts?.manual) {
            showToast("به‌روزرسانی داده‌های داشبورد ناموفق بود.", "error");
          }
          return;
        }
        const json: DashboardResponse = await res.json();
        setData(json);
        setRefreshVersion((v) => v + 1);
      } catch {
        if (opts?.manual) {
          showToast("خطا در برقراری ارتباط با سرور.", "error");
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [selectedTermId, showToast]
  );

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    const onDataChanged = () => {
      loadDashboard({ silent: true });
    };
    window.addEventListener("bitok:data-changed", onDataChanged);
    return () => window.removeEventListener("bitok:data-changed", onDataChanged);
  }, [loadDashboard]);

  useEffect(() => {
    if (!liveEnabled) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        loadDashboard({ silent: true });
      }
    }, LIVE_POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [liveEnabled, loadDashboard]);

  if (loading || !data) {
    return <DashboardSkeleton />;
  }

  const cardMotion = (index: number) => ({
    initial: shouldReduceMotion ? false : { opacity: 0, y: 10 },
    animate: { opacity: 1, y: 0 },
    transition: shouldReduceMotion
      ? { duration: 0 }
      : {
          duration: 0.28,
          delay: index * 0.05,
          ease: [0.23, 1, 0.32, 1] as const,
        },
  });

  const kpiSegments = [
    {
      key: "open" as const,
      label: "تسک‌های باز",
      value: data.kpis.open,
      suffix: "",
      hint: `از کل ${toPersianDigits(data.kpis.total)} تسک دوره`,
      icon: Layers,
      accentClass: "text-[var(--accent)]",
      filter: {
        kind: "open" as const,
        title: "تسک‌های باز دوره",
        subtitle: "تمام کارهایی که در جریان اجرا، وقفه یا توقف هستند",
      },
    },
    {
      key: "overdue" as const,
      label: "عقب‌افتاده از ددلاین",
      value: data.kpis.overdue,
      suffix: "",
      hint: data.kpis.overdue > 0 ? "نیازمند پیگیری فوری" : "بدون تأخیر",
      icon: Clock,
      accentClass:
        data.kpis.overdue > 0
          ? "text-rose-600 dark:text-rose-400"
          : "text-emerald-600 dark:text-emerald-400",
      filter: {
        kind: "overdue" as const,
        title: "تسک‌های عقب‌افتاده",
        subtitle: "تسک‌های باز که از زمان ددلاین عبور کرده‌اند",
      },
    },
    {
      key: "attention" as const,
      label: "وقفه و متوقف‌شده",
      value: data.kpis.attentionNeeded,
      suffix: "",
      hint: `${toPersianDigits(data.kpis.pauseRequested)} درخواست وقفه · ${toPersianDigits(data.kpis.blocked)} متوقف`,
      icon: AlertTriangle,
      accentClass:
        data.kpis.attentionNeeded > 0
          ? "text-amber-600 dark:text-amber-400"
          : "text-[var(--ink-muted)]",
      filter: {
        kind: "attention" as const,
        title: "تسک‌های نیازمند تصمیم یا رفع مانع",
        subtitle: "درخواست‌های وقفه/انصراف و تسک‌های متوقف‌شده",
      },
    },
    {
      key: "completed" as const,
      label: "نرخ تکمیل دوره",
      value: data.kpis.completionRate,
      suffix: "٪",
      hint: `${toPersianDigits(data.kpis.completed)} تسک تکمیل‌شده`,
      icon: CheckCircle2,
      accentClass: "text-emerald-600 dark:text-emerald-400",
      filter: {
        kind: "completed" as const,
        title: "تسک‌های تکمیل‌شده",
        subtitle: "کارهای به‌پایان‌رسیده در این دوره",
      },
    },
  ];

  const cardSurfaceClass =
    "rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 transition-colors hover:border-[var(--border-strong)]";

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <motion.header
        {...cardMotion(0)}
        className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-5 py-4"
      >
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-[var(--ink-primary)]">
            داشبورد تحلیلی زنده
          </h1>
          <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
            نمای یکپارچه شاخص‌ها، مسیر بحرانی رویدادها، گلوگاه‌ها و ریتم فعالیت
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setLiveEnabled((prev) => !prev)}
            title={
              liveEnabled
                ? "پایش خودکار هر ۳۰ ثانیه فعال است (برای توقف کلیک کنید)"
                : "پایش خودکار متوقف است (برای فعال‌سازی کلیک کنید)"
            }
            className={`inline-flex items-center gap-2 rounded-lg border px-3 h-8 text-xs font-medium transition-colors cursor-pointer ${
              liveEnabled
                ? "border-emerald-200 bg-emerald-50/80 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-300"
                : "border-[var(--border-hairline)] bg-[var(--bg-recessed)] text-[var(--ink-muted)]"
            }`}
          >
            <span className="relative flex h-2 w-2 shrink-0">
              {liveEnabled && !shouldReduceMotion && (
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-75" />
              )}
              <span
                className={`relative inline-flex h-2 w-2 rounded-full ${
                  liveEnabled ? "bg-emerald-600 dark:bg-emerald-400" : "bg-[var(--ink-subtle)]"
                }`}
              />
            </span>
            <span>{liveEnabled ? "پایش زنده" : "پایش متوقف"}</span>
            <span className="text-[11px] opacity-80 tabular-nums">
              · {formatTimePersian(data.generatedAt)}
            </span>
          </button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => loadDashboard({ manual: true })}
            disabled={refreshing}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing && !shouldReduceMotion ? "animate-spin" : ""}`}
              strokeWidth={1.75}
            />
            <span>به‌روزرسانی</span>
          </Button>

          <Link href="/">
            <Button type="button" variant="secondary" size="sm">
              <Home className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>بازگشت به خانه</span>
            </Button>
          </Link>
        </div>
      </motion.header>

      {/* Row 1 (Full Width): KPI Pulse Strip with AnimatedNumber */}
      <motion.section
        {...cardMotion(1)}
        aria-label="نوار شاخص‌های حیاتی"
        className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-[var(--border-hairline)] rounded-2xl border border-[var(--border-hairline)] overflow-hidden transition-colors hover:border-[var(--border-strong)]"
      >
        {kpiSegments.map((seg) => (
          <button
            key={seg.key}
            type="button"
            onClick={() => setDrilldownFilter(seg.filter)}
            className="group flex flex-col justify-between bg-[var(--bg-surface)] p-4 sm:p-5 text-right hover:bg-[var(--bg-recessed)] transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2 w-full">
              <span className="text-xs font-medium text-[var(--ink-muted)] group-hover:text-[var(--ink-primary)] transition-colors">
                {seg.label}
              </span>
              <seg.icon className={`h-4 w-4 ${seg.accentClass}`} strokeWidth={1.75} />
            </div>

            <div className="mt-2.5 flex items-baseline justify-between gap-2 w-full">
              <AnimatedNumber
                value={seg.value}
                suffix={seg.suffix}
                className={`text-2xl sm:text-[26px] font-bold ${seg.accentClass}`}
              />
              <span className="text-[11px] text-[var(--ink-subtle)] group-hover:text-[var(--accent)] transition-colors">
                مشاهده جزئیات ←
              </span>
            </div>

            <span className="mt-1 text-[11px] text-[var(--ink-muted)] truncate w-full tabular-nums">
              {seg.hint}
            </span>
          </button>
        ))}
      </motion.section>

      {/* Row 2 (Asymmetric 7 + 5): PowerBiDrilldown + VelocityChart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <motion.section
          {...cardMotion(2)}
          className={`lg:col-span-7 ${cardSurfaceClass} space-y-4`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                تحلیل چندسطحی وضعیت (Drill-Down)
              </h2>
              <p className="text-xs text-[var(--ink-muted)] mt-0.5">
                کلیک روی هر ستون برای پیمایش سلسله‌مراتبی تا فهرست تسک‌ها
              </p>
            </div>
          </div>

          <PowerBiDrilldown
            tree={data.powerBi}
            onSelectTask={(taskId) => setFocusedTaskId(taskId)}
          />
        </motion.section>

        <motion.section
          {...cardMotion(3)}
          className={`lg:col-span-5 ${cardSurfaceClass}`}
        >
          <VelocityChart data={data.velocity} bare />
        </motion.section>
      </div>

      {/* Row 3 (Balanced 6 + 6): EventProgressChart + BottleneckChart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <motion.section
          {...cardMotion(4)}
          className={`lg:col-span-6 ${cardSurfaceClass} space-y-4`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                سلامت و پیشرفت رویدادها (مسیر بحرانی)
              </h2>
              <p className="text-xs text-[var(--ink-muted)] mt-0.5">
                امتیاز سلامت مسیر بحرانی، پیشرفت کلی و میانبر به گراف وابستگی
              </p>
            </div>
            <Link
              href="/tags"
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent)] hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] transition-colors"
            >
              <span>مدیریت رویدادها</span>
              <ArrowUpLeft className="h-3 w-3" strokeWidth={1.75} />
            </Link>
          </div>

          <EventProgressChart
            events={data.events}
            onDrilldown={setDrilldownFilter}
          />
        </motion.section>

        <motion.section
          {...cardMotion(5)}
          className={`lg:col-span-6 ${cardSurfaceClass} space-y-4`}
        >
          <div>
            <h2 className="text-sm font-bold text-[var(--ink-primary)]">
              گلوگاه‌ها و زنجیره توقف‌ها
            </h2>
            <p className="text-xs text-[var(--ink-muted)] mt-0.5">
              ریشه‌یابی دلایل توقف، وقفه و تسک‌هایی که دیگر کارها را منتظر گذاشته‌اند
            </p>
          </div>

          <BottleneckChart
            breakdown={data.bottlenecks.breakdown}
            topBlockingTasks={data.bottlenecks.topBlockingTasks}
            onDrilldown={setDrilldownFilter}
            onOpenTask={(taskId) => setFocusedTaskId(taskId)}
          />
        </motion.section>
      </div>

      {/* Row 4 (Privacy-Safe 12-col Bento) */}
      {data.workload !== null ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <motion.section
            {...cardMotion(6)}
            className={`lg:col-span-7 ${cardSurfaceClass} space-y-4`}
          >
            <div>
              <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                توزیع بار کاری اعضا
              </h2>
              <p className="text-xs text-[var(--ink-muted)] mt-0.5">
                تعادل ظرفیت اعضای تیم؛ کلیک روی هر عضو فهرست تسک‌های او را باز می‌کند
              </p>
            </div>

            <WorkloadChart
              rows={data.workload.rows}
              scope={data.workload.scope}
              onDrilldown={setDrilldownFilter}
            />
          </motion.section>

          <motion.section
            {...cardMotion(7)}
            className={`lg:col-span-5 ${cardSurfaceClass} space-y-4`}
          >
            <div>
              <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                نقشه حرارتی فعالیت ۸۴ روزه
              </h2>
              <p className="text-xs text-[var(--ink-muted)] mt-0.5">
                الگوی روزانه ایجاد و تکمیل تسک‌ها در تقویم شمسی
              </p>
            </div>

            <ActivityHeatmap days={data.heatmap} />
          </motion.section>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <motion.div
            {...cardMotion(6)}
            className="lg:col-span-6 flex [&>section]:w-full [&>section]:transition-colors [&>section]:hover:border-[var(--border-strong)]"
          >
            <BitHealthCard
              bits={data.bitHealth}
              onDrilldown={setDrilldownFilter}
            />
          </motion.div>

          <motion.section
            {...cardMotion(7)}
            className={`lg:col-span-6 ${cardSurfaceClass} space-y-4`}
          >
            <div>
              <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                نقشه حرارتی فعالیت ۸۴ روزه
              </h2>
              <p className="text-xs text-[var(--ink-muted)] mt-0.5">
                الگوی روزانه ایجاد و تکمیل تسک‌ها در تقویم شمسی
              </p>
            </div>

            <ActivityHeatmap days={data.heatmap} />
          </motion.section>
        </div>
      )}

      <DrilldownDrawer
        filter={drilldownFilter}
        termId={selectedTermId}
        refreshTrigger={refreshVersion}
        onClose={() => setDrilldownFilter(null)}
        onOpenTask={(id) => setFocusedTaskId(id)}
      />

      <TaskDetailDrawer
        taskId={focusedTaskId}
        onClose={() => setFocusedTaskId(null)}
        onChanged={() => loadDashboard({ silent: true })}
        onSelectTask={(id) => setFocusedTaskId(id)}
      />
    </div>
  );
}
