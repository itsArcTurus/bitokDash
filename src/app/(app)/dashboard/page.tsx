"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import {
  AlertTriangle,
  ArrowUpLeft,
  CheckCircle2,
  Clock,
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
import {
  CrossBitNetwork,
  type BitNetworkEdge,
  type BitNetworkNode,
} from "@/components/dashboard/cross-bit-network";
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
  bitNetwork?: {
    nodes: BitNetworkNode[];
    edges: BitNetworkEdge[];
  };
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
      accentClass: "text-[var(--ink-primary)]",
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
          : "text-[var(--ink-primary)]",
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
          ? "text-amber-700 dark:text-amber-400"
          : "text-[var(--ink-primary)]",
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
      accentClass: "text-[var(--ink-primary)]",
      filter: {
        kind: "completed" as const,
        title: "تسک‌های تکمیل‌شده",
        subtitle: "کارهای به‌پایان‌رسیده در این دوره",
      },
    },
  ];

  const cardSurfaceClass =
    "rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 transition-colors hover:border-[var(--border-strong)]";

  return (
    <div className="space-y-6">
      {/* Minimal Borderless Header */}
      <motion.header
        {...cardMotion(0)}
        className="flex flex-wrap items-center justify-between gap-4 pt-2"
      >
        <h1 className="text-xl font-bold tracking-tight text-[var(--ink-primary)]">
          داشبورد تحلیلی
        </h1>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setLiveEnabled((prev) => !prev)}
            title={
              liveEnabled
                ? "پایش خودکار هر ۳۰ ثانیه فعال است (برای توقف کلیک کنید)"
                : "پایش خودکار متوقف است (برای فعال‌سازی کلیک کنید)"
            }
            className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 h-8 text-xs font-medium text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer"
          >
            <span
              className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                liveEnabled ? "bg-emerald-600 dark:bg-emerald-400" : "bg-[var(--ink-subtle)]"
              }`}
            />
            <span>{liveEnabled ? "پایش زنده" : "پایش متوقف"}</span>
            <span className="text-[11px] text-[var(--ink-subtle)] tabular-nums">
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
        </div>
      </motion.header>

      {/* Row 1 (Full Width): Calm KPI Pulse Strip */}
      <motion.section
        {...cardMotion(1)}
        aria-label="نوار شاخص‌های حیاتی"
        className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-[var(--border-hairline)] rounded-xl border border-[var(--border-hairline)] overflow-hidden"
      >
        {kpiSegments.map((seg) => (
          <button
            key={seg.key}
            type="button"
            onClick={() => setDrilldownFilter(seg.filter)}
            className="group flex flex-col justify-between bg-[var(--bg-surface)] p-5 text-right hover:bg-[var(--bg-recessed)] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[var(--accent)]"
          >
            <div className="flex items-center justify-between gap-2 w-full">
              <span className="text-xs font-medium text-[var(--ink-muted)] group-hover:text-[var(--ink-primary)] transition-colors">
                {seg.label}
              </span>
              <seg.icon className="h-4 w-4 text-[var(--ink-subtle)]" strokeWidth={1.75} />
            </div>

            <div className="mt-3 flex items-baseline justify-between gap-2 w-full">
              <AnimatedNumber
                value={seg.value}
                suffix={seg.suffix}
                className={`text-2xl font-bold ${seg.accentClass}`}
              />
            </div>

            <span className="mt-1 text-[11px] text-[var(--ink-subtle)] truncate w-full tabular-nums">
              {seg.hint}
            </span>
          </button>
        ))}
      </motion.section>

      {/* Cross-Bit Network & One-Glance Bit Load */}
      {data.bitNetwork && data.bitNetwork.nodes.length > 0 && (
        <motion.section
          {...cardMotion(1.5)}
          className={cardSurfaceClass}
        >
          <CrossBitNetwork
            nodes={data.bitNetwork.nodes}
            edges={data.bitNetwork.edges}
          />
        </motion.section>
      )}

      {/* Row 2 (Highest Operational Urgency): Bottlenecks + Event Critical Path */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <motion.section
          {...cardMotion(2)}
          className={`lg:col-span-6 ${cardSurfaceClass} space-y-4`}
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[var(--ink-primary)]">
              گلوگاه‌ها و زنجیره توقف‌ها
            </h2>
          </div>

          <BottleneckChart
            breakdown={data.bottlenecks.breakdown}
            topBlockingTasks={data.bottlenecks.topBlockingTasks}
            onDrilldown={setDrilldownFilter}
            onOpenTask={(taskId) => setFocusedTaskId(taskId)}
          />
        </motion.section>

        <motion.section
          {...cardMotion(3)}
          className={`lg:col-span-6 ${cardSurfaceClass} space-y-4`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[var(--ink-primary)]">
              سلامت و پیشرفت رویدادها
            </h2>
            <Link
              href="/tags"
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--ink-muted)] hover:text-[var(--accent)] transition-colors"
            >
              <span>مدیریت رویدادها</span>
              <ArrowUpLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
            </Link>
          </div>

          <EventProgressChart
            events={data.events}
            onDrilldown={setDrilldownFilter}
          />
        </motion.section>
      </div>

      {/* Row 3 (Team Capacity / Bit Health + Velocity) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {data.workload !== null ? (
          <motion.section
            {...cardMotion(4)}
            className={`lg:col-span-7 ${cardSurfaceClass} space-y-4`}
          >
            <h2 className="text-sm font-bold text-[var(--ink-primary)]">
              توزیع بار کاری اعضا
            </h2>

            <WorkloadChart
              rows={data.workload.rows}
              scope={data.workload.scope}
              onDrilldown={setDrilldownFilter}
            />
          </motion.section>
        ) : (
          <motion.div
            {...cardMotion(4)}
            className="lg:col-span-7 flex [&>section]:w-full [&>section]:rounded-xl [&>section]:transition-colors [&>section]:hover:border-[var(--border-strong)]"
          >
            <BitHealthCard
              bits={data.bitHealth}
              onDrilldown={setDrilldownFilter}
            />
          </motion.div>
        )}

        <motion.section
          {...cardMotion(5)}
          className={`lg:col-span-5 ${cardSurfaceClass}`}
        >
          <VelocityChart data={data.velocity} bare />
        </motion.section>
      </div>

      {/* Row 4 (Deep Exploration): PowerBiDrilldown + ActivityHeatmap */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <motion.section
          {...cardMotion(6)}
          className={`lg:col-span-7 ${cardSurfaceClass} space-y-4`}
        >
          <h2 className="text-sm font-bold text-[var(--ink-primary)]">
            تحلیل چندسطحی وضعیت
          </h2>

          <PowerBiDrilldown
            tree={data.powerBi}
            onSelectTask={(taskId) => setFocusedTaskId(taskId)}
          />
        </motion.section>

        <motion.section
          {...cardMotion(7)}
          className={`lg:col-span-5 ${cardSurfaceClass} space-y-4`}
        >
          <h2 className="text-sm font-bold text-[var(--ink-primary)]">
            نقشه حرارتی فعالیت ۸۴ روزه
          </h2>

          <ActivityHeatmap days={data.heatmap} />
        </motion.section>
      </div>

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
