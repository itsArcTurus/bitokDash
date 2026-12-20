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
import { AlertTriangle, ShieldCheck } from "lucide-react";
import type { MemberWorkloadRow } from "@/lib/workload-analytics";
import { toPersianDigits } from "@/lib/jalali";
import type { DrilldownFilter } from "./kpi-pulse-strip";

export function WorkloadChart({
  rows,
  scope,
  onDrilldown,
}: {
  rows: MemberWorkloadRow[];
  scope: "association" | "bits" | "event" | "mentor";
  onDrilldown: (filter: DrilldownFilter) => void;
}) {
  const overloaded = rows.filter((r) => r.isOverloaded);
  const scopeSubtitle =
    scope === "association"
      ? "نمای جامع انجمن: آمار اعضای فعال"
      : scope === "event"
        ? "نمای کوردینیتور: اعضای رویداد تحت مدیریت (فعالیت در سایر بخش‌ها به‌صورت تجمیعی)"
        : scope === "mentor"
          ? "نمای منتور: اعضای نقش‌های تحت هدایت شما"
          : "نمای هد بیت: اعضای محدوده بیت شما";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-[var(--ink-muted)]">
          <ShieldCheck className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.75} />
          <span>{scopeSubtitle}</span>
        </div>
      </div>

      {overloaded.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 dark:bg-amber-950/30 dark:border-amber-800/60 px-4 py-3 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" strokeWidth={1.75} />
          <div>
            <strong>پیشنهاد بازتوزیع فشار کاری:</strong>{" "}
            {overloaded.map((o) => o.fullName).join("، ")} در حال حاضر{" "}
            {overloaded.length === 1 ? "فشار کاری بالایی دارد" : "فشار کاری بالایی دارند"} (۵+ تسک باز یا ۲+ تسک عقب‌افتاده). برای حمایت به‌موقع، بخشی از کارها را واگذار یا اولویت‌بندی کنید.
          </div>
        </div>
      )}

      <div className="h-72 w-full" dir="ltr">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 10, right: 16, left: -12, bottom: 10 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" />
            <XAxis
              dataKey="fullName"
              tick={{ fontSize: 11, fill: "var(--ink-primary)" }}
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
              formatter={(value, name) => {
                const labels: Record<string, string> = {
                  completedCount: "تکمیل‌شده",
                  inProgressCount: "در حال انجام",
                  blockedOrPausedCount: "وقفه / متوقف",
                  otherBitsActiveCount: "فعال در سایر بیت‌ها (ناشناس)",
                };
                return [toPersianDigits(Number(value)), labels[String(name)] ?? name];
              }}
            />
            <Bar dataKey="completedCount" stackId="a" fill="#047857" radius={[0, 0, 0, 0]} />
            <Bar dataKey="inProgressCount" stackId="a" fill="#254EDB" />
            <Bar dataKey="blockedOrPausedCount" stackId="a" fill="#BE123C" />
            <Bar
              dataKey="otherBitsActiveCount"
              stackId="a"
              fill="#94A3B8"
              radius={[4, 4, 0, 0]}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {rows.map((r) => (
          <button
            key={r.userId}
            type="button"
            onClick={() =>
              onDrilldown({
                kind: "member",
                value: r.userId,
                title: `تسک‌های ${r.fullName}`,
                subtitle: `${toPersianDigits(r.totalActiveCount)} تسک فعال · ${toPersianDigits(r.totalOverdueCount)} عقب‌افتاده`,
              })
            }
            className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2.5 text-right hover:border-[var(--accent)] transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white"
                style={{ backgroundColor: r.avatarColor }}
              >
                {r.fullName.slice(0, 1)}
              </span>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[var(--ink-primary)] truncate">
                  {r.fullName}
                </div>
                <div className="text-[11px] text-[var(--ink-muted)] tabular-nums">
                  {toPersianDigits(r.totalActiveCount)} فعال · {toPersianDigits(r.completedCount)} تکمیل
                </div>
              </div>
            </div>
            {r.isOverloaded && (
              <span className="shrink-0 rounded-full bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 px-2 py-0.5 text-[10px] font-bold text-rose-700 dark:text-rose-300">
                فشار بالا
              </span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}
