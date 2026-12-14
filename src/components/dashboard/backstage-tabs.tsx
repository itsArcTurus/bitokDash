"use client";

import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Activity,
  AlertOctagon,
  ChevronDown,
  ChevronUp,
  Tag,
  Users,
} from "lucide-react";
import { useApp } from "@/components/providers/app-context";
import { Skeleton } from "@/components/ui/skeleton";
import { WorkloadChart } from "./workload-chart";
import { BottleneckChart } from "./bottleneck-chart";
import { EventProgressChart } from "./event-progress-chart";
import { ActivityHeatmap } from "./activity-heatmap";
import type { DrilldownFilter } from "./kpi-pulse-strip";

import type { MemberWorkloadRow } from "@/lib/workload-analytics";

type BackstageTabId = "bottlenecks" | "events" | "heatmap" | "workload";

interface BottleneckResponse {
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
}

interface EventProgressRow {
  tagId: string;
  name: string;
  color: string;
  isShared: boolean;
  total: number;
  completed: number;
  open: number;
  blocked: number;
  progress: number;
  bitNames: string[];
}

interface HeatmapDayRow {
  dateKey: string;
  jalaliLabel: string;
  created: number;
  completed: number;
  total: number;
}

export function BackstageTabs({
  onDrilldown,
  onOpenTask,
}: {
  onDrilldown: (filter: DrilldownFilter) => void;
  onOpenTask: (taskId: string) => void;
}) {
  const { me, selectedTermId } = useApp();
  const canViewWorkload = Boolean(me?.permissions.canViewAnyWorkload);

  const [expanded, setExpanded] = useState(true);
  const [activeTab, setActiveTab] = useState<BackstageTabId>(
    canViewWorkload ? "workload" : "bottlenecks"
  );

  const [loading, setLoading] = useState(false);
  const [workloadData, setWorkloadData] = useState<{
    scope: "association" | "bits";
    rows: MemberWorkloadRow[];
  } | null>(null);
  const [bottleneckData, setBottleneckData] = useState<BottleneckResponse | null>(null);
  const [eventsData, setEventsData] = useState<EventProgressRow[]>([]);
  const [heatmapData, setHeatmapData] = useState<HeatmapDayRow[]>([]);

  useEffect(() => {
    if (!canViewWorkload && activeTab === "workload") {
      setActiveTab("bottlenecks");
    }
  }, [canViewWorkload, activeTab]);

  useEffect(() => {
    if (!expanded || !selectedTermId) return;
    setLoading(true);
    const qs = `?termId=${encodeURIComponent(selectedTermId)}`;

    const load = async () => {
      try {
        if (activeTab === "workload" && canViewWorkload) {
          const res = await fetch(`/api/analytics/workload${qs}`, { cache: "no-store" });
          if (res.ok) setWorkloadData(await res.json());
        } else if (activeTab === "bottlenecks") {
          const res = await fetch(`/api/analytics/bottlenecks${qs}`, { cache: "no-store" });
          if (res.ok) setBottleneckData(await res.json());
        } else if (activeTab === "events") {
          const res = await fetch(`/api/analytics/events${qs}`, { cache: "no-store" });
          if (res.ok) {
            const d = await res.json();
            setEventsData(d.events ?? []);
          }
        } else if (activeTab === "heatmap") {
          const res = await fetch(`/api/analytics/heatmap${qs}`, { cache: "no-store" });
          if (res.ok) {
            const d = await res.json();
            setHeatmapData(d.days ?? []);
          }
        }
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [activeTab, expanded, selectedTermId, canViewWorkload]);

  const tabs: Array<{
    id: BackstageTabId;
    label: string;
    icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  }> = [
    ...(canViewWorkload
      ? [{ id: "workload" as const, label: "بار کاری اعضا", icon: Users }]
      : []),
    { id: "bottlenecks", label: "گلوگاه‌ها و دلایل", icon: AlertOctagon },
    { id: "events", label: "پیشرفت رویدادها و تگ‌ها", icon: Tag },
    { id: "heatmap", label: "هیت‌مپ فعالیت شمسی", icon: Activity },
  ];

  return (
    <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] bg-[var(--bg-recessed)]/55 px-5 py-3.5">
        <div>
          <h2 className="text-sm font-bold text-[var(--ink-primary)]">
            تحلیل‌های عمیق پشت‌صحنه (Drill-Down)
          </h2>
          <p className="text-[11px] text-[var(--ink-muted)] mt-0.5">
            جزییات تکمیلی و ریشه‌یابی گلوگاه‌ها؛ هر بخش با کلیک روی نمودار به تسک‌ها باز می‌شود
          </p>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-recessed)] transition-colors cursor-pointer"
        >
          <span>{expanded ? "جمع‌کردن پشت‌صحنه" : "بازکردن تحلیل‌ها"}</span>
          {expanded ? (
            <ChevronUp className="h-3.5 w-3.5" strokeWidth={1.75} />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.75} />
          )}
        </button>
      </div>

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22 }}
            className="overflow-hidden"
          >
            <div className="p-5 space-y-5">
              <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-[var(--bg-recessed)] p-1 w-fit">
                {tabs.map((tab) => {
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`relative inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? "text-[var(--ink-primary)] font-semibold"
                          : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                      }`}
                    >
                      {active && (
                        <motion.div
                          layoutId="backstage-tab-pill"
                          className="absolute inset-0 rounded-lg bg-[var(--bg-surface)] shadow-xs border border-[var(--border-hairline)]"
                          transition={{ type: "spring", stiffness: 450, damping: 35 }}
                        />
                      )}
                      <tab.icon className="relative z-10 h-3.5 w-3.5" strokeWidth={1.75} />
                      <span className="relative z-10">{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              {loading ? (
                <Skeleton className="h-64 rounded-xl" />
              ) : (
                <AnimatePresence mode="wait">
                  <motion.div
                    key={activeTab}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.16 }}
                  >
                    {activeTab === "workload" && workloadData && (
                      <WorkloadChart
                        rows={workloadData.rows}
                        scope={workloadData.scope}
                        onDrilldown={onDrilldown}
                      />
                    )}
                    {activeTab === "bottlenecks" && bottleneckData && (
                      <BottleneckChart
                        breakdown={bottleneckData.breakdown ?? []}
                        topBlockingTasks={bottleneckData.topBlockingTasks ?? []}
                        onDrilldown={onDrilldown}
                        onOpenTask={onOpenTask}
                      />
                    )}
                    {activeTab === "events" && (
                      <EventProgressChart
                        events={eventsData}
                        onDrilldown={onDrilldown}
                      />
                    )}
                    {activeTab === "heatmap" && (
                      <ActivityHeatmap days={heatmapData} />
                    )}
                  </motion.div>
                </AnimatePresence>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
