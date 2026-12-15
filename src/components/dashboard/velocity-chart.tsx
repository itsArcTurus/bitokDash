"use client";

import React from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toPersianDigits } from "@/lib/jalali";

export interface VelocityPoint {
  weekLabel: string;
  created: number;
  completed: number;
}

export function VelocityChart({
  data,
  bare = false,
}: {
  data: VelocityPoint[];
  bare?: boolean;
}) {
  const content = (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-[var(--ink-primary)]">
            روند ایجاد و تکمیل تسک‌ها (۶ هفته اخیر)
          </h2>
          <p className="text-xs text-[var(--ink-muted)] mt-0.5">
            مقایسه ریتم تعریف کارهای جدید با نرخ به‌پایان‌رسیدن آن‌ها
          </p>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-[var(--ink-muted)]">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-[#254EDB]" />
            ایجادشده
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-[#047857]" />
            تکمیل‌شده
          </span>
        </div>
      </div>

      <div className="h-60 w-full" dir="ltr">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 8, right: 10, left: -16, bottom: 0 }}>
            <defs>
              <linearGradient id="gradCreated" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#254EDB" stopOpacity={0.22} />
                <stop offset="95%" stopColor="#254EDB" stopOpacity={0.0} />
              </linearGradient>
              <linearGradient id="gradCompleted" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#047857" stopOpacity={0.24} />
                <stop offset="95%" stopColor="#047857" stopOpacity={0.0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" />
            <XAxis
              dataKey="weekLabel"
              tick={{ fontSize: 11, fill: "var(--ink-muted)" }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              allowDecimals={false}
              tick={{ fontSize: 11, fill: "var(--ink-muted)" }}
              tickFormatter={(v) => toPersianDigits(v)}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              cursor={{ stroke: "var(--border-strong)", strokeWidth: 1 }}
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
              formatter={(value, name) => [
                toPersianDigits(Number(value)),
                name === "created" ? "ایجادشده" : "تکمیل‌شده",
              ]}
            />
            <Area
              type="monotone"
              dataKey="created"
              stroke="#254EDB"
              strokeWidth={2}
              fill="url(#gradCreated)"
            />
            <Area
              type="monotone"
              dataKey="completed"
              stroke="#047857"
              strokeWidth={2}
              fill="url(#gradCompleted)"
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );

  if (bare) {
    return content;
  }

  return (
    <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
      {content}
    </section>
  );
}
