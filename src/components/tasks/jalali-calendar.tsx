"use client";

import React, { useMemo, useState } from "react";
import { CalendarClock, ChevronLeft, ChevronRight } from "lucide-react";
import {
  getJalaliMonthGrid,
  JALALI_MONTH_NAMES,
  JALALI_WEEKDAY_SHORT,
  toJalaliDate,
  toLocalDateKey,
  toPersianDigits,
} from "@/lib/jalali";
import type { HydratedTask } from "@/lib/task-queries";

export interface CalendarMeetingItem {
  id: string;
  title: string;
  startsAt: string;
  durationMinutes: number;
  location: string;
  bitName: string | null;
  bitColor: string | null;
  audienceType: string;
  myStatus?: string | null;
}

function formatMeetingTimeFa(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return toPersianDigits(`${hh}:${mm}`);
}

export function JalaliCalendar({
  tasks,
  meetings = [],
  onSelectTask,
  onSelectMeeting,
}: {
  tasks: HydratedTask[];
  meetings?: CalendarMeetingItem[];
  onSelectTask: (id: string) => void;
  onSelectMeeting?: (meeting: CalendarMeetingItem) => void;
}) {
  const todayJ = useMemo(() => toJalaliDate(new Date()), []);
  const [year, setYear] = useState(todayJ.jy);
  const [month, setMonth] = useState(todayJ.jm);

  const cells = useMemo(() => getJalaliMonthGrid(year, month), [year, month]);

  const tasksByDate = useMemo(() => {
    const map = new Map<string, HydratedTask[]>();
    for (const t of tasks) {
      if (!t.deadline) continue;
      const key = toLocalDateKey(t.deadline);
      const list = map.get(key) ?? [];
      list.push(t);
      map.set(key, list);
    }
    return map;
  }, [tasks]);

  const meetingsByDate = useMemo(() => {
    const map = new Map<string, CalendarMeetingItem[]>();
    for (const m of meetings) {
      if (!m.startsAt) continue;
      const key = toLocalDateKey(m.startsAt);
      const list = map.get(key) ?? [];
      list.push(m);
      map.set(key, list);
    }
    return map;
  }, [meetings]);

  const shift = (delta: number) => {
    let m = month + delta;
    let y = year;
    if (m < 1) {
      m = 12;
      y--;
    } else if (m > 12) {
      m = 1;
      y++;
    }
    setMonth(m);
    setYear(y);
  };

  const todayKey = toLocalDateKey(new Date());

  return (
    <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
      <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-5 py-3.5">
        <div className="text-sm font-bold text-[var(--ink-primary)] tabular-nums">
          {JALALI_MONTH_NAMES[month - 1]} {toPersianDigits(year)}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => shift(-1)}
            className="rounded-lg border border-[var(--border-hairline)] p-1.5 hover:bg-[var(--bg-recessed)] cursor-pointer"
          >
            <ChevronRight className="h-4 w-4" strokeWidth={1.75} />
          </button>
          <button
            type="button"
            onClick={() => {
              setYear(todayJ.jy);
              setMonth(todayJ.jm);
            }}
            className="rounded-lg border border-[var(--border-hairline)] px-2.5 py-1 text-xs font-medium hover:bg-[var(--bg-recessed)] cursor-pointer"
          >
            امروز
          </button>
          <button
            type="button"
            onClick={() => shift(1)}
            className="rounded-lg border border-[var(--border-hairline)] p-1.5 hover:bg-[var(--bg-recessed)] cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 border-b border-[var(--border-hairline)] bg-[var(--bg-recessed)]/50 text-center text-xs font-semibold text-[var(--ink-muted)]">
        {JALALI_WEEKDAY_SHORT.map((d) => (
          <div key={d} className="py-2">
            {d}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 divide-x divide-x-reverse divide-y divide-[var(--border-hairline)]">
        {cells.map((cell) => {
          const dayMeetings = meetingsByDate.get(cell.isoDate) ?? [];
          const dayTasks = tasksByDate.get(cell.isoDate) ?? [];
          const visibleMeetings = dayMeetings.slice(0, 2);
          const visibleTasks = dayTasks.slice(0, 3);
          const overflowCount =
            dayMeetings.length -
            visibleMeetings.length +
            (dayTasks.length - visibleTasks.length);
          const isToday = cell.isoDate === todayKey;

          return (
            <div
              key={cell.isoDate}
              className={`min-h-[104px] p-2 ${
                cell.inCurrentMonth
                  ? "bg-[var(--bg-surface)]"
                  : "bg-[var(--bg-recessed)]/35 opacity-55"
              }`}
            >
              <div className="flex items-center justify-between mb-1.5">
                <span
                  className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs tabular-nums ${
                    isToday
                      ? "bg-[var(--accent)] text-white font-bold"
                      : "text-[var(--ink-muted)] font-medium"
                  }`}
                >
                  {toPersianDigits(cell.jd)}
                </span>
              </div>
              <div className="space-y-1">
                {visibleMeetings.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onSelectMeeting?.(m)}
                    className="flex w-full items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50/80 px-1.5 py-1 text-right text-[10px] text-indigo-800 hover:border-indigo-400 dark:border-indigo-800/70 dark:bg-indigo-950/50 dark:text-indigo-200 dark:hover:border-indigo-500 transition-colors cursor-pointer"
                  >
                    <CalendarClock
                      className="h-3 w-3 shrink-0 text-indigo-600 dark:text-indigo-300"
                      strokeWidth={1.75}
                    />
                    <span className="shrink-0 font-semibold tabular-nums">
                      {formatMeetingTimeFa(m.startsAt)}
                    </span>
                    <span className="truncate font-medium">{m.title}</span>
                  </button>
                ))}
                {visibleTasks.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onSelectTask(t.id)}
                    className="flex w-full items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-1.5 py-1 text-right text-[10px] hover:border-[var(--accent)] transition-colors cursor-pointer"
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: t.bitColor }}
                    />
                    <span
                      className={`truncate ${
                        t.status === "completed"
                          ? "line-through text-[var(--ink-subtle)]"
                          : "font-medium text-[var(--ink-primary)]"
                      }`}
                    >
                      {t.title}
                    </span>
                  </button>
                ))}
                {overflowCount > 0 && (
                  <div className="text-[10px] text-[var(--ink-subtle)] px-1 tabular-nums">
                    +{toPersianDigits(overflowCount)} مورد دیگر
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
