"use client";

import React from "react";
import { motion } from "motion/react";
import { AlertTriangle, CheckCircle2, Clock, Layers } from "lucide-react";
import { toPersianDigits } from "@/lib/jalali";

export type DrilldownFilter = {
  kind: "open" | "overdue" | "attention" | "completed" | "bit" | "tag" | "reason" | "member";
  value?: string;
  title: string;
  subtitle?: string;
};

interface KpiData {
  total: number;
  open: number;
  completed: number;
  overdue: number;
  attentionNeeded: number;
  pauseRequested: number;
  blocked: number;
  completionRate: number;
}

export function KpiPulseStrip({
  kpis,
  onDrilldown,
}: {
  kpis: KpiData;
  onDrilldown: (filter: DrilldownFilter) => void;
}) {
  const segments = [
    {
      key: "open" as const,
      label: "تسک‌های باز",
      value: toPersianDigits(kpis.open),
      hint: `از کل ${toPersianDigits(kpis.total)} تسک دوره`,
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
      value: toPersianDigits(kpis.overdue),
      hint: kpis.overdue > 0 ? "نیازمند پیگیری فوری" : "بدون تأخیر",
      icon: Clock,
      accentClass: kpis.overdue > 0 ? "text-rose-600 dark:text-rose-400" : "text-emerald-600",
      filter: {
        kind: "overdue" as const,
        title: "تسک‌های عقب‌افتاده",
        subtitle: "تسک‌های باز که از زمان ددلاین عبور کرده‌اند",
      },
    },
    {
      key: "attention" as const,
      label: "وقفه و متوقف‌شده",
      value: toPersianDigits(kpis.attentionNeeded),
      hint: `${toPersianDigits(kpis.pauseRequested)} درخواست وقفه · ${toPersianDigits(kpis.blocked)} متوقف`,
      icon: AlertTriangle,
      accentClass:
        kpis.attentionNeeded > 0 ? "text-amber-600 dark:text-amber-400" : "text-[var(--ink-muted)]",
      filter: {
        kind: "attention" as const,
        title: "تسک‌های نیازمند تصمیم یا رفع مانع",
        subtitle: "درخواست‌های وقفه/انصراف و تسک‌های متوقف‌شده",
      },
    },
    {
      key: "completed" as const,
      label: "نرخ تکمیل دوره",
      value: `${toPersianDigits(kpis.completionRate)}٪`,
      hint: `${toPersianDigits(kpis.completed)} تسک تکمیل‌شده`,
      icon: CheckCircle2,
      accentClass: "text-emerald-600 dark:text-emerald-400",
      filter: {
        kind: "completed" as const,
        title: "تسک‌های تکمیل‌شده",
        subtitle: "کارهای به‌پایان‌رسیده در این دوره",
      },
    },
  ];

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x lg:divide-x-reverse divide-[var(--border-hairline)] rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
      {segments.map((seg, i) => (
        <motion.button
          key={seg.key}
          type="button"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: i * 0.03, duration: 0.18 }}
          onClick={() => onDrilldown(seg.filter)}
          className="group flex flex-col justify-between p-4 sm:p-5 text-right hover:bg-[var(--bg-recessed)]/55 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2 w-full">
            <span className="text-xs font-medium text-[var(--ink-muted)] group-hover:text-[var(--ink-primary)] transition-colors">
              {seg.label}
            </span>
            <seg.icon className={`h-4 w-4 ${seg.accentClass}`} strokeWidth={1.75} />
          </div>
          <div className="mt-2.5 flex items-baseline justify-between gap-2 w-full">
            <span className={`text-2xl sm:text-[26px] font-bold tabular-nums ${seg.accentClass}`}>
              {seg.value}
            </span>
            <span className="text-[11px] text-[var(--ink-subtle)] group-hover:text-[var(--accent)] transition-colors">
              مشاهده جزئیات ←
            </span>
          </div>
          <span className="mt-1 text-[11px] text-[var(--ink-muted)] truncate w-full">
            {seg.hint}
          </span>
        </motion.button>
      ))}
    </div>
  );
}
