"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "motion/react";
import {
  AlertTriangle,
  ArrowUpLeft,
  CalendarClock,
  CheckCircle2,
  Clock,
  FolderKanban,
  Layers,
  RefreshCw,
  Users,
} from "lucide-react";
import { useApp } from "@/components/providers/app-context";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
import { formatJalali, toPersianDigits } from "@/lib/jalali";
import type { MemberWorkloadRow } from "@/lib/workload-analytics";
import type { PowerBiTree } from "@/lib/powerbi-types";

interface DashboardResponse {
  roleView:
    | "secretary"
    | "head_of_bit"
    | "coordinator"
    | "mentor"
    | "bit_member"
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
    unassigned?: number;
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
      href?: string;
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
  } | null;
  workload: {
    scope: "association" | "bits" | "event" | "mentor";
    rows: MemberWorkloadRow[];
  } | null;
  publicOverview?: {
    associationName: string;
    associationDescription: string;
    activeBitsCount: number;
    activeMembersCount: number;
    upcomingMeetingsCount: number;
    upcomingMeetings: Array<{
      id: string;
      title: string;
      startsAt: string;
      location: string;
    }>;
    bitDirectory: Array<{
      id: string;
      name: string;
      description: string;
      color: string;
    }>;
  } | null;
}

const LIVE_POLL_INTERVAL_MS = 30_000;

const ROLE_SCOPE_BADGE: Record<DashboardResponse["roleView"], string> = {
  secretary: "نمای جامع انجمن",
  head_of_bit: "نمای جامع شورا و بیت‌ها",
  coordinator: "نمای محدوده رویدادهای تحت مدیریت",
  mentor: "نمای نقش‌ها و تسک‌های تحت منتورینگ",
  bit_member: "نمای فعالیت‌ها و تسک‌های من",
  association_member: "نمای عمومی انجمن",
};

function formatTimePersian(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  const ss = String(date.getSeconds()).padStart(2, "0");
  return toPersianDigits(`${hh}:${mm}:${ss}`);
}

export default function LivingDashboardPage() {
  const router = useRouter();
  const { selectedTermId } = useApp();
  const { showToast } = useToast();
  const shouldReduceMotion = useReducedMotion();

  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [liveEnabled, setLiveEnabled] = useState(true);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [drilldownFilter, setDrilldownFilter] = useState<DrilldownFilter | null>(null);

  const loadDashboard = useCallback(
    async (opts?: { manual?: boolean; silent?: boolean }) => {
      const termQuery = selectedTermId ? encodeURIComponent(selectedTermId) : "";
      if (!opts?.silent) {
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
    void loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    const onDataChanged = () => {
      void loadDashboard({ silent: true });
    };
    window.addEventListener("bitok:data-changed", onDataChanged);
    return () => window.removeEventListener("bitok:data-changed", onDataChanged);
  }, [loadDashboard]);

  useEffect(() => {
    if (!liveEnabled) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void loadDashboard({ silent: true });
      }
    }, LIVE_POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [liveEnabled, loadDashboard]);

  const navigateToLinkedItem = useCallback(
    (taskId: string, href?: string) => {
      setDrilldownFilter(null);
      router.push(href || `/tasks?focus=${encodeURIComponent(taskId)}`);
    },
    [router]
  );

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

  const isLeaderView =
    data.roleView === "secretary" ||
    data.roleView === "head_of_bit" ||
    data.roleView === "coordinator" ||
    data.roleView === "mentor";
  const isFullCoreLeader =
    data.roleView === "secretary" || data.roleView === "head_of_bit";
  const isPlainAssociationMember = data.roleView === "association_member";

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
        title: "تسک‌های باز",
        subtitle: "کارهای در جریان، متوقف یا بدون مسئول در محدوده دسترسی شما",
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
        subtitle: "تسک‌های باز که از موعد مقرر عبور کرده‌اند",
      },
    },
    {
      key: "attention" as const,
      label: "وقفه و متوقف‌شده",
      value: data.kpis.attentionNeeded,
      suffix: "",
      hint: `${toPersianDigits(data.kpis.pauseRequested)} درخواست باز · ${toPersianDigits(data.kpis.blocked)} متوقف`,
      icon: AlertTriangle,
      accentClass:
        data.kpis.attentionNeeded > 0
          ? "text-amber-700 dark:text-amber-400"
          : "text-[var(--ink-primary)]",
      filter: {
        kind: "attention" as const,
        title: "تسک‌های نیازمند توجه",
        subtitle: "تسک‌های متوقف، بدون مسئول یا دارای درخواست وقفه/انصراف باز",
      },
    },
    {
      key: "completed" as const,
      label: "نرخ تکمیل",
      value: data.kpis.completionRate,
      suffix: "٪",
      hint: `${toPersianDigits(data.kpis.completed)} تسک تکمیل‌شده`,
      icon: CheckCircle2,
      accentClass: "text-[var(--ink-primary)]",
      filter: {
        kind: "completed" as const,
        title: "تسک‌های تکمیل‌شده",
        subtitle: "کارهای به‌پایان‌رسیده در محدوده دسترسی شما",
      },
    },
  ];

  const cardSurfaceClass =
    "rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 transition-colors hover:border-[var(--border-strong)]";

  return (
    <div className="space-y-6">
      {/* Header */}
      <motion.header
        {...cardMotion(0)}
        className="flex flex-wrap items-center justify-between gap-4 pt-2"
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-xl font-bold tracking-tight text-[var(--ink-primary)]">
            داشبورد تحلیلی
          </h1>
          <Badge className="bg-[var(--bg-recessed)] text-[var(--ink-muted)] border-[var(--border-hairline)]">
            {ROLE_SCOPE_BADGE[data.roleView]}
          </Badge>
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
            onClick={() => void loadDashboard({ manual: true })}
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

      {/* Plain Association Member: Non-confidential Overview + Links */}
      {isPlainAssociationMember && data.publicOverview && (
        <div className="space-y-6">
          <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Link
              href="/bits"
              className={`${cardSurfaceClass} flex items-center justify-between gap-3 group`}
            >
              <div>
                <div className="text-xs text-[var(--ink-muted)]">بیت‌های تخصصی انجمن</div>
                <div className="mt-1.5 text-2xl font-bold tabular-nums text-[var(--ink-primary)] group-hover:text-[var(--accent)]">
                  {toPersianDigits(data.publicOverview.activeBitsCount)} بیت
                </div>
              </div>
              <Layers className="h-5 w-5 text-[var(--ink-subtle)] group-hover:text-[var(--accent)]" />
            </Link>

            <Link
              href="/members"
              className={`${cardSurfaceClass} flex items-center justify-between gap-3 group`}
            >
              <div>
                <div className="text-xs text-[var(--ink-muted)]">اعضای فعال انجمن</div>
                <div className="mt-1.5 text-2xl font-bold tabular-nums text-[var(--ink-primary)] group-hover:text-[var(--accent)]">
                  {toPersianDigits(data.publicOverview.activeMembersCount)} نفر
                </div>
              </div>
              <Users className="h-5 w-5 text-[var(--ink-subtle)] group-hover:text-[var(--accent)]" />
            </Link>

            <Link
              href="/meetings"
              className={`${cardSurfaceClass} flex items-center justify-between gap-3 group`}
            >
              <div>
                <div className="text-xs text-[var(--ink-muted)]">جلسات پیش‌رو</div>
                <div className="mt-1.5 text-2xl font-bold tabular-nums text-[var(--ink-primary)] group-hover:text-[var(--accent)]">
                  {toPersianDigits(data.publicOverview.upcomingMeetingsCount)} جلسه
                </div>
              </div>
              <CalendarClock className="h-5 w-5 text-[var(--ink-subtle)] group-hover:text-[var(--accent)]" />
            </Link>
          </section>

          <section className={cardSurfaceClass}>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                  ساختار بیت‌های {data.publicOverview.associationName}
                </h2>
                <p className="text-xs text-[var(--ink-muted)] mt-0.5">
                  هنوز مسئولیت اجرایی یا عضویت در بیت یا رویدادی برای شما ثبت نشده است؛ برای آشنایی با تیم‌ها می‌توانید به فهرست بیت‌ها و جلسات سر بزنید.
                </p>
              </div>
              <Link href="/bits">
                <Button size="sm" variant="outline">
                  <span>مشاهده فهرست بیت‌ها</span>
                  <ArrowUpLeft className="h-3.5 w-3.5" />
                </Button>
              </Link>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {data.publicOverview.bitDirectory.map((b) => (
                <Link
                  key={b.id}
                  href="/bits"
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 hover:border-[var(--accent)] transition-colors space-y-1.5"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: b.color }}
                    />
                    <span className="text-xs font-bold text-[var(--ink-primary)]">
                      {b.name}
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--ink-muted)] line-clamp-2">
                    {b.description || "تیم تخصصی انجمن"}
                  </p>
                </Link>
              ))}
            </div>
          </section>

          {data.publicOverview.upcomingMeetings.length > 0 && (
            <section className={cardSurfaceClass}>
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                  جلسات عمومی و دعوت‌شده‌های پیش‌رو
                </h2>
                <Link
                  href="/meetings"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
                >
                  <span>مشاهده تقویم جلسات</span>
                  <ArrowUpLeft className="h-3.5 w-3.5" />
                </Link>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {data.publicOverview.upcomingMeetings.map((m) => (
                  <Link
                    key={m.id}
                    href="/meetings"
                    className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 hover:border-[var(--accent)] transition-colors flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="font-semibold text-[var(--ink-primary)] truncate">
                      {m.title}
                    </span>
                    <span className="text-[11px] text-[var(--ink-muted)] tabular-nums shrink-0">
                      {formatJalali(m.startsAt, "short")}
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Operational & Personal Dashboard Views */}
      {!isPlainAssociationMember && (
        <>
          {/* Row 1: Calm KPI Pulse Strip (Click opens read-only Drilldown with links) */}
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

          {/* Cross-Bit Network (Secretary & Head of Bit ONLY) */}
          {isFullCoreLeader && data.bitNetwork && data.bitNetwork.nodes.length > 0 && (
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

          {/* Row 2: Bottlenecks (Leaders/Mentors only) + Events Progress (All active roles) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {isLeaderView && (
              <motion.section
                {...cardMotion(2)}
                className="lg:col-span-6 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 transition-colors hover:border-[var(--border-strong)] space-y-4"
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
                  onOpenTask={navigateToLinkedItem}
                />
              </motion.section>
            )}

            <motion.section
              {...cardMotion(3)}
              className={`${
                isLeaderView ? "lg:col-span-6" : "lg:col-span-12"
              } ${cardSurfaceClass} space-y-4`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                  سلامت و پیشرفت رویدادها
                </h2>
                <Link
                  href="/events"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[var(--ink-muted)] hover:text-[var(--accent)] transition-colors"
                >
                  <FolderKanban className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>فهرست رویدادها</span>
                  <ArrowUpLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
                </Link>
              </div>

              <EventProgressChart
                events={data.events}
                onDrilldown={setDrilldownFilter}
              />
            </motion.section>
          </div>

          {/* Row 3: Workload (Leaders/Mentors) + Velocity (All active roles) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {isLeaderView && data.workload !== null && (
              <motion.section
                {...cardMotion(4)}
                className={`lg:col-span-7 ${cardSurfaceClass} space-y-4`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                    توزیع بار کاری تیم
                  </h2>
                  <Link
                    href="/tags"
                    className="inline-flex items-center gap-1 text-xs font-medium text-[var(--ink-muted)] hover:text-[var(--accent)] transition-colors"
                  >
                    <span>نقش‌ها و منتورها</span>
                    <ArrowUpLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </Link>
                </div>

                <WorkloadChart
                  rows={data.workload.rows}
                  scope={data.workload.scope}
                  onDrilldown={setDrilldownFilter}
                />
              </motion.section>
            )}

            <motion.section
              {...cardMotion(5)}
              className={`${
                isLeaderView && data.workload !== null ? "lg:col-span-5" : "lg:col-span-12"
              } ${cardSurfaceClass}`}
            >
              <VelocityChart data={data.velocity} bare />
            </motion.section>
          </div>

          {/* Bit Health Card for Secretary & Head of Bit */}
          {isFullCoreLeader && data.bitHealth.length > 0 && (
            <motion.div {...cardMotion(5.5)}>
              <BitHealthCard
                bits={data.bitHealth}
                onDrilldown={setDrilldownFilter}
              />
            </motion.div>
          )}

          {/* Row 4: PowerBiDrilldown + ActivityHeatmap */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {data.powerBi.level0.length > 0 && (
              <motion.section
                {...cardMotion(6)}
                className={`lg:col-span-7 ${cardSurfaceClass} space-y-4`}
              >
                <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                  تحلیل چندسطحی وضعیت و دسترسی سریع
                </h2>

                <PowerBiDrilldown
                  tree={data.powerBi}
                  onSelectTask={navigateToLinkedItem}
                />
              </motion.section>
            )}

            <motion.section
              {...cardMotion(7)}
              className={`${
                data.powerBi.level0.length > 0 ? "lg:col-span-5" : "lg:col-span-12"
              } ${cardSurfaceClass} space-y-4`}
            >
              <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                نقشه حرارتی فعالیت ۸۴ روزه
              </h2>

              <ActivityHeatmap days={data.heatmap} />
            </motion.section>
          </div>
        </>
      )}

      <DrilldownDrawer
        filter={drilldownFilter}
        termId={selectedTermId}
        refreshTrigger={refreshVersion}
        onClose={() => setDrilldownFilter(null)}
        onOpenTask={navigateToLinkedItem}
      />
    </div>
  );
}
