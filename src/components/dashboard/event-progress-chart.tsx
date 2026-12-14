"use client";

import React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Tag } from "lucide-react";
import { toPersianDigits } from "@/lib/jalali";
import type { DrilldownFilter } from "./kpi-pulse-strip";

interface EventItem {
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

export function EventProgressChart({
  events,
  onDrilldown,
}: {
  events: EventItem[];
  onDrilldown: (filter: DrilldownFilter) => void;
}) {
  if (events.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-[var(--border-hairline)] p-8 text-center text-xs text-[var(--ink-muted)]">
        هنوز تگ رویدادی تعریف نشده است.
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-6 h-64" dir="ltr">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={events}
            layout="vertical"
            margin={{ top: 10, right: 16, left: 10, bottom: 10 }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" />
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
              width={135}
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
            <Bar dataKey="open" stackId="e" fill="#254EDB" radius={[0, 4, 4, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="lg:col-span-6 space-y-2.5">
        {events.map((ev) => (
          <button
            key={ev.tagId}
            type="button"
            onClick={() =>
              onDrilldown({
                kind: "tag",
                value: ev.tagId,
                title: `رویداد: ${ev.name}`,
                subtitle: ev.bitNames.length > 0 ? `بیت‌های درگیر: ${ev.bitNames.join("، ")}` : undefined,
              })
            }
            className="block w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-right hover:border-[var(--accent)] transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Tag className="h-3.5 w-3.5 shrink-0" style={{ color: ev.color }} strokeWidth={1.75} />
                <span className="text-xs font-semibold text-[var(--ink-primary)] truncate">
                  {ev.name}
                </span>
                {ev.isShared && (
                  <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--accent)]">
                    رویداد مشترک
                  </span>
                )}
              </div>
              <span className="text-xs font-bold tabular-nums text-[var(--ink-primary)]">
                {toPersianDigits(ev.progress)}٪
              </span>
            </div>
            <div className="mt-2 h-1.5 w-full rounded-full bg-[var(--bg-recessed)] overflow-hidden">
              <div
                className="h-full rounded-full"
                style={{ width: `${ev.progress}%`, backgroundColor: ev.color }}
              />
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-[var(--ink-muted)] tabular-nums">
              <span>
                {ev.bitNames.length > 0 ? ev.bitNames.join(" · ") : "بدون تسک"}
              </span>
              <span>
                {toPersianDigits(ev.completed)} از {toPersianDigits(ev.total)} تسک
              </span>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
