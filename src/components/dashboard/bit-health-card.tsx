"use client";

import React from "react";
import { toPersianDigits } from "@/lib/jalali";
import type { DrilldownFilter } from "./kpi-pulse-strip";

export interface BitHealthItem {
  bitId: string;
  name: string;
  slug: string;
  color: string;
  total: number;
  open: number;
  completed: number;
  overdue: number;
  blocked: number;
  progress: number;
}

export function BitHealthCard({
  bits,
  onDrilldown,
}: {
  bits: BitHealthItem[];
  onDrilldown: (filter: DrilldownFilter) => void;
}) {
  return (
    <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 flex flex-col justify-between">
      <div>
        <h2 className="text-sm font-bold text-[var(--ink-primary)]">
          وضعیت پیشرفت بیت‌ها
        </h2>
        <p className="text-xs text-[var(--ink-muted)] mt-0.5">
          کلیک روی هر بیت، تسک‌های همان تیم را در کشوی دریل‌داون باز می‌کند
        </p>
      </div>

      <div className="mt-4 space-y-3">
        {bits.map((b) => (
          <button
            key={b.bitId}
            type="button"
            onClick={() =>
              onDrilldown({
                kind: "bit",
                value: b.bitId,
                title: `جزئیات بیت ${b.name}`,
                subtitle: `${toPersianDigits(b.completed)} تکمیل‌شده · ${toPersianDigits(b.open)} باز · ${toPersianDigits(b.overdue)} عقب‌افتاده`,
              })
            }
            className="block w-full text-right rounded-xl border border-transparent hover:border-[var(--border-hairline)] hover:bg-[var(--bg-recessed)]/50 p-2.5 -mx-2.5 transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="h-2.5 w-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: b.color }}
                />
                <span className="font-semibold text-[var(--ink-primary)] truncate">
                  {b.name}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0 tabular-nums text-[11px]">
                {b.overdue > 0 && (
                  <span className="text-rose-600 dark:text-rose-400 font-medium">
                    {toPersianDigits(b.overdue)} عقب‌افتاده
                  </span>
                )}
                {b.blocked > 0 && (
                  <span className="text-amber-600 dark:text-amber-400">
                    {toPersianDigits(b.blocked)} متوقف
                  </span>
                )}
                <span className="font-bold text-[var(--ink-primary)]">
                  {toPersianDigits(b.progress)}٪
                </span>
              </div>
            </div>
            <div className="h-2 w-full rounded-full bg-[var(--bg-recessed)] overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${b.progress}%`,
                  backgroundColor: b.color,
                }}
              />
            </div>
          </button>
        ))}
      </div>
    </section>
  );
}
