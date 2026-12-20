"use client";

import React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Link2 } from "lucide-react";
import { toPersianDigits } from "@/lib/jalali";
import type { DrilldownFilter } from "./kpi-pulse-strip";

interface BreakdownItem {
  key: string;
  label: string;
  kind: "block" | "pause" | "cancel";
  count: number;
}

interface TopBlockerItem {
  id: string;
  title: string;
  bitName: string;
  bitColor: string;
  status: string;
  dependentsCount: number;
  assigneeName: string | null;
  href?: string;
}

const KIND_COLOR = {
  block: "#BE123C",
  pause: "#B45309",
  cancel: "#57534E",
};

export function BottleneckChart({
  breakdown,
  topBlockingTasks,
  onDrilldown,
  onOpenTask,
}: {
  breakdown: BreakdownItem[];
  topBlockingTasks: TopBlockerItem[];
  onDrilldown: (filter: DrilldownFilter) => void;
  onOpenTask: (taskId: string, href?: string) => void;
}) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-7">
        <div className="text-xs font-semibold text-[var(--ink-primary)] mb-2">
          تفکیک علل توقف، وقفه و لغو
        </div>
        {breakdown.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--border-hairline)] p-8 text-center text-xs text-[var(--ink-muted)]">
            هنوز گلوگاه یا دلیل لغوی در این دوره ثبت نشده است.
          </div>
        ) : (
          <div className="h-64 w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={breakdown}
                layout="vertical"
                margin={{ top: 5, right: 20, left: 20, bottom: 5 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" />
                <XAxis
                  type="number"
                  allowDecimals={false}
                  tickFormatter={(v) => toPersianDigits(v)}
                  tick={{ fontSize: 11, fill: "var(--ink-muted)" }}
                />
                <YAxis
                  type="category"
                  dataKey="label"
                  width={165}
                  tick={{ fontSize: 11, fill: "var(--ink-primary)" }}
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
                  formatter={(v) => [toPersianDigits(Number(v)), "تعداد تسک"]}
                />
                <Bar
                  dataKey="count"
                  radius={[0, 6, 6, 0]}
                  cursor="pointer"
                  onClick={(entry) => {
                    if (entry?.key) {
                      onDrilldown({
                        kind: "reason",
                        value: entry.key,
                        title: entry.label,
                        subtitle: "فهرست تسک‌های دارای این علت",
                      });
                    }
                  }}
                >
                  {breakdown.map((b) => (
                    <Cell key={b.key} fill={KIND_COLOR[b.kind]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      <div className="lg:col-span-5">
        <div className="text-xs font-semibold text-[var(--ink-primary)] mb-2">
          تسک‌هایی که بقیه کارها را معطل کرده‌اند
        </div>
        {topBlockingTasks.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--border-hairline)] p-8 text-center text-xs text-[var(--ink-muted)]">
            هیچ زنجیره وابستگی مسدودی در جریان نیست.
          </div>
        ) : (
          <div className="space-y-2">
            {topBlockingTasks.map((bt) => (
              <button
                key={bt.id}
                type="button"
                onClick={() => onOpenTask(bt.id, bt.href)}
                className="flex w-full items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-right hover:border-[var(--accent)] transition-colors cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2 w-2 rounded-full shrink-0"
                      style={{ backgroundColor: bt.bitColor }}
                    />
                    <span className="text-xs font-semibold text-[var(--ink-primary)] truncate">
                      {bt.title}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-[var(--ink-muted)]">
                    {bt.bitName} · {bt.assigneeName ?? "بدون مسئول"}
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 px-2 py-0.5 text-[11px] font-bold text-rose-700 dark:text-rose-300 tabular-nums shrink-0">
                  <Link2 className="h-3 w-3" strokeWidth={1.75} />
                  {toPersianDigits(bt.dependentsCount)} معطل
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
