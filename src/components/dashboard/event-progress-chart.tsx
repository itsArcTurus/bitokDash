"use client";

import React from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { GitBranch, Tag } from "lucide-react";
import { formatRelativeJalali, toPersianDigits } from "@/lib/jalali";
import type { DrilldownFilter } from "./kpi-pulse-strip";

export interface EventItem {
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
  targetDate?: string | null;
  healthScore?: number;
  healthStatus?: "healthy" | "at_risk" | "critical";
  healthLabel?: string;
  criticalPathLength?: number;
  canEnter?: boolean;
  href?: string;
}

const HEALTH_PILL_STYLES: Record<
  "healthy" | "at_risk" | "critical",
  { badgeClass: string; dotClass: string; defaultLabel: string }
> = {
  healthy: {
    badgeClass:
      "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70",
    dotClass: "bg-emerald-600 dark:bg-emerald-400",
    defaultLabel: "سالم",
  },
  at_risk: {
    badgeClass:
      "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70",
    dotClass: "bg-amber-600 dark:bg-amber-400",
    defaultLabel: "نیازمند توجه",
  },
  critical: {
    badgeClass:
      "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/70",
    dotClass: "bg-rose-600 dark:bg-rose-400",
    defaultLabel: "بحرانی",
  },
};

function resolveHealthMeta(ev: EventItem) {
  if (ev.healthScore === undefined) return null;
  const status: "healthy" | "at_risk" | "critical" =
    ev.healthStatus ??
    (ev.healthScore >= 75
      ? "healthy"
      : ev.healthScore >= 45
        ? "at_risk"
        : "critical");
  const style = HEALTH_PILL_STYLES[status];
  return {
    status,
    label: ev.healthLabel ?? style.defaultLabel,
    score: ev.healthScore,
    badgeClass: style.badgeClass,
    dotClass: style.dotClass,
  };
}

export function EventProgressChart({
  events,
  onDrilldown,
}: {
  events: EventItem[];
  onDrilldown: (filter: DrilldownFilter) => void;
}) {
  const shouldReduceMotion = useReducedMotion();

  if (events.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-[var(--border-hairline)] p-8 text-center text-xs text-[var(--ink-muted)]">
        هنوز تگ رویدادی تعریف نشده است.
      </div>
    );
  }

  return (
    <div className="@container">
      <div className="grid grid-cols-1 @2xl:grid-cols-12 gap-5 items-start">
        <div className="@2xl:col-span-6 h-56 w-full" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={events}
              layout="vertical"
              margin={{ top: 8, right: 14, left: 6, bottom: 8 }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="var(--border-hairline)"
              />
              <XAxis
                type="number"
                allowDecimals={false}
                tickFormatter={(v) => toPersianDigits(v)}
                tick={{ fontSize: 11, fill: "var(--ink-muted)" }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                type="category"
                dataKey="name"
                width={125}
                tick={{ fontSize: 11, fill: "var(--ink-primary)" }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                cursor={{ fill: "var(--chart-hover)" }}
                contentStyle={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-hairline)",
                  borderRadius: "12px",
                  fontSize: "12px",
                  direction: "rtl",
                  color: "var(--ink-primary)",
                }}
                itemStyle={{ color: "var(--ink-primary)" }}
                labelStyle={{ color: "var(--ink-muted)" }}
                formatter={(v, name) => [
                  toPersianDigits(Number(v)),
                  name === "completed" ? "تکمیل‌شده" : "باز",
                ]}
              />
              <Bar dataKey="completed" stackId="e" fill="#047857" />
              <Bar
                dataKey="open"
                stackId="e"
                fill="#254EDB"
                radius={[0, 4, 4, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="@2xl:col-span-6 space-y-2.5">
          {events.map((ev, idx) => {
            const clampedProgress = Math.max(0, Math.min(100, ev.progress));
            const health = resolveHealthMeta(ev);
            const targetLabel = ev.targetDate
              ? formatRelativeJalali(ev.targetDate).label
              : null;

            const triggerDrilldown = () =>
              onDrilldown({
                kind: "tag",
                value: ev.tagId,
                title: `رویداد: ${ev.name}`,
                subtitle:
                  ev.bitNames.length > 0
                    ? `بیت‌های درگیر: ${ev.bitNames.join("، ")}`
                    : undefined,
              });

            return (
              <div
                key={ev.tagId}
                role="button"
                tabIndex={0}
                onClick={triggerDrilldown}
                onKeyDown={(e) => {
                  if (
                    e.target === e.currentTarget &&
                    (e.key === "Enter" || e.key === " ")
                  ) {
                    e.preventDefault();
                    triggerDrilldown();
                  }
                }}
                className="group block w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-right hover:border-[var(--accent)] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Tag
                      className="h-3.5 w-3.5 shrink-0"
                      style={{ color: ev.color }}
                      strokeWidth={1.75}
                    />
                    <span className="text-xs font-semibold text-[var(--ink-primary)] group-hover:text-[var(--accent)] transition-colors truncate">
                      {ev.name}
                    </span>
                    {ev.isShared && (
                      <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--accent)] shrink-0">
                        رویداد مشترک
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {health && (
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold tabular-nums ${health.badgeClass}`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${health.dotClass}`}
                        />
                        <span>
                          {health.label} · {toPersianDigits(health.score)}٪
                        </span>
                      </span>
                    )}
                    {ev.canEnter !== false && (
                      <Link
                        href={ev.href || `/events/${ev.tagId}`}
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-medium text-[var(--accent)] hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] transition-colors"
                      >
                        <GitBranch className="h-3 w-3" strokeWidth={1.75} />
                        <span>مشاهده رویداد</span>
                      </Link>
                    )}
                    <span className="text-xs font-bold tabular-nums text-[var(--ink-primary)] mr-0.5">
                      {toPersianDigits(clampedProgress)}٪
                    </span>
                  </div>
                </div>

                <div className="mt-2 h-1.5 w-full rounded-full bg-[var(--bg-recessed)] overflow-hidden">
                  <motion.div
                    className="h-full rounded-full"
                    initial={
                      shouldReduceMotion
                        ? { width: `${clampedProgress}%` }
                        : { width: "0%" }
                    }
                    animate={{ width: `${clampedProgress}%` }}
                    transition={
                      shouldReduceMotion
                        ? { duration: 0 }
                        : {
                            duration: 0.65,
                            ease: [0.23, 1, 0.32, 1],
                            delay: Math.min(idx * 0.04, 0.2),
                          }
                    }
                    style={{ backgroundColor: ev.color }}
                  />
                </div>

                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--ink-muted)] tabular-nums">
                  <span className="truncate">
                    {ev.bitNames.length > 0 ? ev.bitNames.join(" · ") : "بدون تسک"}
                    {targetLabel ? ` · هدف: ${targetLabel}` : ""}
                  </span>
                  <span className="shrink-0">
                    {toPersianDigits(ev.completed)} از{" "}
                    {toPersianDigits(ev.total)} تسک
                    {ev.criticalPathLength !== undefined &&
                    ev.criticalPathLength > 0
                      ? ` · ${toPersianDigits(ev.criticalPathLength)} گره بحرانی`
                      : ""}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
