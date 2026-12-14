"use client";

import React, { useState } from "react";
import { toPersianDigits } from "@/lib/jalali";

interface HeatmapDay {
  dateKey: string;
  jalaliLabel: string;
  created: number;
  completed: number;
  total: number;
}

export function ActivityHeatmap({ days }: { days: HeatmapDay[] }) {
  const [hovered, setHovered] = useState<HeatmapDay | null>(null);

  const weeks: HeatmapDay[][] = [];
  for (let i = 0; i < days.length; i += 7) {
    weeks.push(days.slice(i, i + 7));
  }

  const getColor = (total: number) => {
    if (total === 0) return "var(--bg-recessed)";
    if (total === 1) return "#93C5FD";
    if (total === 2) return "#3B82F6";
    if (total === 3) return "#254EDB";
    return "#1E3A8A";
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-[var(--ink-muted)]">
          ریتم فعالیت ۵۶ روز اخیر انجمن (ایجاد و تکمیل تسک‌ها در تقویم شمسی)
        </div>
        <div className="h-5 text-xs font-medium text-[var(--ink-primary)] tabular-nums">
          {hovered ? (
            <span>
              {hovered.jalaliLabel}: {toPersianDigits(hovered.created)} ایجاد ·{" "}
              {toPersianDigits(hovered.completed)} تکمیل
            </span>
          ) : (
            <span className="text-[var(--ink-subtle)]">
              برای مشاهده جزئیات روی هر روز بروید
            </span>
          )}
        </div>
      </div>

      <div className="overflow-x-auto pb-1">
        <svg
          width={weeks.length * 26 + 8}
          height={7 * 22 + 8}
          className="block"
          role="img"
          aria-label="نمودار حرارتی فعالیت‌های انجمن"
        >
          {weeks.map((week, wi) =>
            week.map((day, di) => (
              <rect
                key={day.dateKey}
                x={wi * 26 + 4}
                y={di * 22 + 4}
                width={17}
                height={17}
                rx={4}
                fill={getColor(day.total)}
                stroke="var(--border-hairline)"
                strokeWidth={0.75}
                className="cursor-pointer transition-opacity hover:opacity-80"
                onMouseEnter={() => setHovered(day)}
              />
            ))
          )}
        </svg>
      </div>

      <div className="flex items-center gap-2 text-[11px] text-[var(--ink-muted)]">
        <span>کمتر</span>
        {[0, 1, 2, 3, 4].map((lvl) => (
          <span
            key={lvl}
            className="h-3 w-3 rounded-[3px] border border-[var(--border-hairline)]"
            style={{ backgroundColor: getColor(lvl) }}
          />
        ))}
        <span>بیشتر</span>
      </div>
    </div>
  );
}
