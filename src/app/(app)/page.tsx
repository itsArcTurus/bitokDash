"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import {
  AlertTriangle,
  ArrowUpLeft,
  CheckCircle2,
  Circle,
  KeyRound,
  Layers,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useApp } from "@/components/providers/app-context";
import { Badge } from "@/components/ui/badge";
import { DashboardSkeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { PowerBiDrilldown } from "@/components/dashboard/powerbi-drilldown";
import { VelocityChart, type VelocityPoint } from "@/components/dashboard/velocity-chart";
import { WorkloadChart } from "@/components/dashboard/workload-chart";
import { ActivityHeatmap } from "@/components/dashboard/activity-heatmap";
import { TaskDetailDrawer } from "@/components/tasks/task-detail-drawer";
import { TASK_STATUS_META } from "@/lib/constants";
import { toPersianDigits } from "@/lib/jalali";
import type { HydratedTask } from "@/lib/task-queries";
import type { MemberWorkloadRow } from "@/lib/workload-analytics";
import type { PowerBiTree } from "@/app/api/analytics/powerbi/route";

interface PowerBiDashboardResponse {
  roleView:
    | "secretary"
    | "coordinator"
    | "bit_member"
    | "mentor"
    | "association_member";
  summary: {
    open: number;
    overdue: number;
    completed: number;
    blockedOrPaused: number;
    pathHealthScore: number;
  };
  todayTasks: HydratedTask[];
  powerBi: PowerBiTree;
  velocity: VelocityPoint[];
  heatmap: Array<{
    dateKey: string;
    jalaliLabel: string;
    created: number;
    completed: number;
    total: number;
  }>;
  workload: {
    scope: "association" | "bits";
    rows: MemberWorkloadRow[];
  } | null;
  bitSummaries: Array<{
    id: string;
    name: string;
    slug: string;
    color: string;
    open: number;
    overdue: number;
    progress: number;
  }>;
  aiConfigured: boolean;
}

type CenterLens = "drilldown" | "velocity" | "workload" | "heatmap";

export default function DashboardPage() {
  const { me, selectedTermId } = useApp();
  const { showToast } = useToast();
  const [data, setData] = useState<PowerBiDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [lens, setLens] = useState<CenterLens>("drilldown");
  const [focusedTaskId, setFocusedTaskId] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    if (!selectedTermId) return;
    try {
      const res = await fetch(
        `/api/analytics/powerbi?termId=${encodeURIComponent(selectedTermId)}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const json: PowerBiDashboardResponse = await res.json();
        setData(json);
      }
    } finally {
      setLoading(false);
    }
  }, [selectedTermId]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    const onDataChanged = () => loadDashboard();
    window.addEventListener("bitok:data-changed", onDataChanged);
    return () => window.removeEventListener("bitok:data-changed", onDataChanged);
  }, [loadDashboard]);

  // Reset invalid lens when switching demo roles
  useEffect(() => {
    if (data && lens === "workload" && !data.workload) {
      setLens("drilldown");
    }
  }, [data, lens]);

  const toggleMyTaskComplete = async (t: HydratedTask) => {
    const next = t.status === "completed" ? "in_progress" : "completed";
    const res = await fetch(`/api/tasks/${t.id}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: next }),
    });
    if (res.ok) {
      showToast(
        next === "completed" ? "تسک تکمیل شد." : "تسک به در حال انجام برگشت.",
        "success"
      );
      loadDashboard();
    }
  };

  if (loading || !data) {
    return <DashboardSkeleton />;
  }

  const col1Title =
    data.roleView === "bit_member"
      ? "تسک‌های من امروز"
      : data.roleView === "coordinator"
        ? "امروز بیت من"
        : data.roleView === "secretary"
          ? "امروز و تصمیم‌های فوری"
          : "رویدادها و ددلاین‌ها";

  const col3Title =
    data.roleView === "bit_member"
      ? "سلامت مسیر و هیت‌مپ من"
      : data.roleView === "coordinator"
        ? "نبض تیم بیت من"
        : "نبض زنده انجمن";

  const lenses: Array<{ id: CenterLens; label: string }> = [
    { id: "drilldown", label: "نمودار ستونی وضعیت" },
    { id: "velocity", label: "نمودار روند ۶ هفته" },
    ...(data.workload ? [{ id: "workload" as const, label: "نمودار بار کاری" }] : []),
    {
      id: "heatmap",
      label: data.roleView === "bit_member" ? "نقشه حرارتی من" : "نقشه حرارتی فعالیت",
    },
  ];

  const overloaded = (data.workload?.rows ?? []).filter((r) => r.isOverloaded);

  return (
    <div className="space-y-4">
      {/* Minimal 3-Column Wireframe Canvas */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Column 1 (Right): Today / Role Focus List */}
        <section className="lg:col-span-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-sm font-bold text-[var(--ink-primary)]">
              {col1Title}
            </h1>
            <Link
              href={data.roleView === "bit_member" ? "/tasks?mine=true" : "/tasks"}
              className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[var(--accent)] hover:underline"
            >
              <span>همه</span>
              <ArrowUpLeft className="h-3 w-3" strokeWidth={1.75} />
            </Link>
          </div>

          <div className="grid grid-cols-3 gap-1.5 text-center rounded-xl bg-[var(--bg-recessed)] p-2 tabular-nums">
            <div>
              <div className="text-sm font-bold text-[var(--accent)]">
                {toPersianDigits(data.summary.open)}
              </div>
              <div className="text-[10px] text-[var(--ink-muted)]">باز</div>
            </div>
            <div>
              <div className="text-sm font-bold text-rose-500">
                {toPersianDigits(data.summary.overdue)}
              </div>
              <div className="text-[10px] text-[var(--ink-muted)]">عقب‌افتاده</div>
            </div>
            <div>
              <div className="text-sm font-bold text-emerald-500">
                {toPersianDigits(data.summary.completed)}
              </div>
              <div className="text-[10px] text-[var(--ink-muted)]">تکمیل</div>
            </div>
          </div>

          <div className="divide-y divide-[var(--border-hairline)]">
            {data.todayTasks.length === 0 ? (
              <div className="py-8 text-center text-xs text-[var(--ink-muted)]">
                مورد فوری برای امروز ثبت نشده است.
              </div>
            ) : (
              data.todayTasks.map((t) => (
                <div
                  key={t.id}
                  className="py-2.5 first:pt-1 last:pb-0 flex items-start gap-2"
                >
                  {data.roleView === "bit_member" && (
                    <button
                      type="button"
                      onClick={() => toggleMyTaskComplete(t)}
                      title="تکمیل سریع"
                      className="mt-0.5 text-[var(--ink-muted)] hover:text-emerald-500 cursor-pointer shrink-0"
                    >
                      {t.status === "completed" ? (
                        <CheckCircle2
                          className="h-4 w-4 text-emerald-500"
                          strokeWidth={1.75}
                        />
                      ) : (
                        <Circle className="h-4 w-4" strokeWidth={1.75} />
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setFocusedTaskId(t.id)}
                    className="flex-1 min-w-0 text-right group cursor-pointer"
                  >
                    <div className="text-xs font-medium text-[var(--ink-primary)] group-hover:text-[var(--accent)] transition-colors truncate">
                      {t.title}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-[var(--ink-muted)]">
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ backgroundColor: t.bitColor }}
                      />
                      <span>{t.bitName}</span>
                      <span>·</span>
                      <span
                        className={`tabular-nums ${
                          t.relativeDeadline.isOverdue
                            ? "text-rose-500 font-semibold"
                            : ""
                        }`}
                      >
                        {t.relativeDeadline.label}
                      </span>
                      {t.status !== "in_progress" && (
                        <Badge className={TASK_STATUS_META[t.status].pillClass}>
                          {TASK_STATUS_META[t.status].shortLabel}
                        </Badge>
                      )}
                    </div>
                  </button>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Column 2 (Center): Interactive Status & Performance Charts */}
        <section className="lg:col-span-6 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-3">
            <h2 className="text-sm font-bold text-[var(--ink-primary)]">
              {data.roleView === "bit_member"
                ? "نمودار وضعیت مسیر من"
                : data.roleView === "coordinator"
                  ? "نمودار وضعیت بیت من"
                  : "نمودارهای وضعیت و عملکرد"}
            </h2>

            <div className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-[var(--bg-recessed)] p-1">
              {lenses.map((item) => {
                const active = lens === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setLens(item.id)}
                    className={`relative rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                      active
                        ? "text-[var(--ink-primary)] font-semibold"
                        : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    {active && (
                      <motion.div
                        layoutId="center-lens-pill"
                        className="absolute inset-0 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)]"
                        transition={{ type: "spring", stiffness: 450, damping: 34 }}
                      />
                    )}
                    <span className="relative z-10">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {lens === "drilldown" && (
            <PowerBiDrilldown
              tree={data.powerBi}
              onSelectTask={(id) => setFocusedTaskId(id)}
            />
          )}
          {lens === "velocity" && <VelocityChart data={data.velocity} />}
          {lens === "workload" && data.workload && (
            <WorkloadChart
              rows={data.workload.rows}
              scope={data.workload.scope}
              onDrilldown={() => {}}
            />
          )}
          {lens === "heatmap" && <ActivityHeatmap days={data.heatmap} />}
        </section>

        {/* Column 3 (Left): Role-Tailored Live Status Panel */}
        <section className="lg:col-span-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-4">
          <h2 className="text-sm font-bold text-[var(--ink-primary)]">
            {col3Title}
          </h2>

          {data.roleView === "bit_member" ? (
            <div className="space-y-4">
              {/* Path Health Gauge for Bit Member */}
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recessed)] p-3.5 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[var(--ink-muted)]">شاخص سلامت مسیر شما</span>
                  <span className="text-lg font-bold text-emerald-500 tabular-nums">
                    {toPersianDigits(data.summary.pathHealthScore)}٪
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-[var(--bg-canvas)] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                    style={{ width: `${data.summary.pathHealthScore}%` }}
                  />
                </div>
                <p className="text-[11px] text-[var(--ink-muted)] leading-5">
                  {data.summary.overdue === 0
                    ? "عالی! هیچ تسک عقب‌افتاده‌ای ندارید."
                    : `${toPersianDigits(data.summary.overdue)} تسک نیازمند توجه یا درخواست وقفه است.`}
                </p>
              </div>

              {/* Mini Personal Activity Heatmap preview */}
              <div>
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="font-semibold text-[var(--ink-primary)]">
                    هیت‌مپ فعالیت شخصی
                  </span>
                  <button
                    type="button"
                    onClick={() => setLens("heatmap")}
                    className="text-[11px] text-[var(--accent)] hover:underline cursor-pointer"
                  >
                    نمای بزرگ
                  </button>
                </div>
                <div className="grid grid-cols-12 gap-1">
                  {data.heatmap.slice(-48).map((d) => (
                    <div
                      key={d.dateKey}
                      title={`${d.jalaliLabel}: ${toPersianDigits(d.total)}`}
                      className="h-3 rounded-[3px] border border-[var(--border-hairline)]"
                      style={{
                        backgroundColor:
                          d.total === 0
                            ? "var(--bg-recessed)"
                            : d.total === 1
                              ? "#60A5FA"
                              : "#254EDB",
                      }}
                    />
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Bit Health Compact List */}
              <div className="space-y-2.5">
                {data.bitSummaries.map((b) => (
                  <Link
                    key={b.id}
                    href={`/bits/${b.slug}`}
                    className="block rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5 hover:bg-[var(--bg-hover)] hover:border-[var(--accent)] transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                      <span className="flex items-center gap-1.5 font-semibold truncate">
                        <span
                          className="h-2 w-2 rounded-full shrink-0"
                          style={{ backgroundColor: b.color }}
                        />
                        {b.name}
                      </span>
                      <span className="tabular-nums font-bold text-[var(--ink-primary)]">
                        {toPersianDigits(b.progress)}٪
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[var(--bg-recessed)] overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${b.progress}%`, backgroundColor: b.color }}
                      />
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[10px] text-[var(--ink-muted)] tabular-nums">
                      <span>{toPersianDigits(b.open)} باز</span>
                      {b.overdue > 0 && (
                        <span className="text-rose-500">
                          {toPersianDigits(b.overdue)} عقب‌افتاده
                        </span>
                      )}
                    </div>
                  </Link>
                ))}
              </div>

              {/* Supportive Overloaded Indicator for Managers */}
              {data.workload && overloaded.length > 0 && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs space-y-1.5">
                  <div className="flex items-center gap-1.5 font-bold text-amber-400">
                    <AlertTriangle className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>نیازمند حمایت ظرفیت</span>
                  </div>
                  <p className="text-[11px] text-[var(--ink-muted)] leading-5">
                    {overloaded.map((o) => o.fullName).join("، ")} فشار کاری بالایی دارند.
                  </p>
                  <button
                    type="button"
                    onClick={() => setLens("workload")}
                    className="text-[11px] font-semibold text-[var(--accent)] hover:underline cursor-pointer"
                  >
                    بررسی بار کاری اعضا ←
                  </button>
                </div>
              )}

              {/* Secretary-only AI Key Status Pill */}
              {me?.permissions.isSecretary && (
                <Link
                  href="/settings#ai-settings"
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recessed)] px-3 py-2.5 text-xs hover:bg-[var(--bg-hover)] transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Sparkles className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" strokeWidth={1.75} />
                    <span className="truncate">
                      {data.aiConfigured ? "هوش مصنوعی فعال است" : "تنظیم کلید API هوش مصنوعی"}
                    </span>
                  </div>
                  <KeyRound className="h-3.5 w-3.5 text-[var(--ink-muted)] shrink-0" strokeWidth={1.75} />
                </Link>
              )}

              {!data.workload && (
                <div className="flex items-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recessed)] px-3 py-2.5 text-[11px] text-[var(--ink-muted)]">
                  <ShieldCheck className="h-4 w-4 text-[var(--accent)] shrink-0" strokeWidth={1.75} />
                  <span>نمای شفاف کل انجمن بدون رتبه‌بندی فردی.</span>
                </div>
              )}
            </div>
          )}

          {data.roleView === "bit_member" && (
            <Link
              href="/bits"
              className="flex items-center justify-between rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] transition-colors"
            >
              <span className="inline-flex items-center gap-1.5">
                <Layers className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>مشاهده وضعیت سایر بیت‌ها</span>
              </span>
              <ArrowUpLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
            </Link>
          )}
        </section>
      </div>

      <TaskDetailDrawer
        taskId={focusedTaskId}
        allTasks={data.todayTasks}
        onClose={() => setFocusedTaskId(null)}
        onChanged={loadDashboard}
        onSelectTask={(id) => setFocusedTaskId(id)}
      />
    </div>
  );
}
