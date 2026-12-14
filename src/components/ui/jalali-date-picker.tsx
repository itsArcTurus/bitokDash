"use client";

import React, { useMemo, useState } from "react";
import { Calendar, ChevronLeft, ChevronRight, X } from "lucide-react";
import {
  formatJalali,
  getJalaliMonthGrid,
  JALALI_MONTH_NAMES,
  JALALI_WEEKDAY_SHORT,
  parseJalaliToISO,
  toJalaliDate,
  toPersianDigits,
} from "@/lib/jalali";

interface JalaliDatePickerProps {
  value: string | null;
  onChange: (iso: string | null) => void;
  placeholder?: string;
  compact?: boolean;
}

export function JalaliDatePicker({
  value,
  onChange,
  placeholder = "انتخاب ددلاین",
  compact = false,
}: JalaliDatePickerProps) {
  const initialJ = useMemo(
    () => toJalaliDate(value || new Date()),
    [value]
  );
  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(initialJ.jy);
  const [viewMonth, setViewMonth] = useState(initialJ.jm);

  const cells = useMemo(
    () => getJalaliMonthGrid(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const selectedJ = value ? toJalaliDate(value) : null;

  const shiftMonth = (delta: number) => {
    let m = viewMonth + delta;
    let y = viewYear;
    if (m < 1) {
      m = 12;
      y--;
    } else if (m > 12) {
      m = 1;
      y++;
    }
    setViewMonth(m);
    setViewYear(y);
  };

  return (
    <div className="relative inline-block">
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className={`inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-primary)] hover:bg-[var(--bg-recessed)] transition-colors cursor-pointer ${
            compact ? "h-8 px-2.5 text-xs" : "h-9 px-3 text-xs"
          }`}
        >
          <Calendar className="h-3.5 w-3.5 text-[var(--ink-muted)]" strokeWidth={1.75} />
          <span className="tabular-nums">
            {value ? formatJalali(value, "short") : placeholder}
          </span>
        </button>
        {value && (
          <button
            type="button"
            onClick={() => onChange(null)}
            aria-label="پاک کردن تاریخ"
            className="rounded-md p-1 text-[var(--ink-muted)] hover:bg-[var(--bg-recessed)] cursor-pointer"
          >
            <X className="h-3 w-3" strokeWidth={1.75} />
          </button>
        )}
      </div>

      {open && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setOpen(false)}
          />
          <div className="absolute left-0 top-full z-50 mt-1.5 w-64 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 shadow-xl">
            <div className="mb-2 flex items-center justify-between">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                className="rounded-md p-1 hover:bg-[var(--bg-recessed)] cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" strokeWidth={1.75} />
              </button>
              <span className="text-xs font-semibold tabular-nums">
                {JALALI_MONTH_NAMES[viewMonth - 1]} {toPersianDigits(viewYear)}
              </span>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                className="rounded-md p-1 hover:bg-[var(--bg-recessed)] cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-medium text-[var(--ink-muted)] mb-1">
              {JALALI_WEEKDAY_SHORT.map((d) => (
                <span key={d}>{d}</span>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1">
              {cells.map((c) => {
                const isSelected =
                  selectedJ &&
                  selectedJ.jy === c.jy &&
                  selectedJ.jm === c.jm &&
                  selectedJ.jd === c.jd;
                return (
                  <button
                    key={c.isoDate}
                    type="button"
                    onClick={() => {
                      onChange(parseJalaliToISO(c.jy, c.jm, c.jd));
                      setOpen(false);
                    }}
                    className={`h-7 rounded-md text-xs tabular-nums transition-colors cursor-pointer ${
                      isSelected
                        ? "bg-[var(--accent)] text-white font-bold"
                        : c.inCurrentMonth
                          ? "text-[var(--ink-primary)] hover:bg-[var(--bg-recessed)]"
                          : "text-[var(--ink-subtle)] opacity-45 hover:bg-[var(--bg-recessed)]"
                    }`}
                  >
                    {toPersianDigits(c.jd)}
                  </button>
                );
              })}
            </div>

            <div className="mt-2.5 flex items-center justify-between border-t border-[var(--border-hairline)] pt-2">
              <button
                type="button"
                onClick={() => {
                  const today = new Date();
                  onChange(today.toISOString());
                  setOpen(false);
                }}
                className="text-[11px] font-medium text-[var(--accent)] hover:underline cursor-pointer"
              >
                امروز
              </button>
              <button
                type="button"
                onClick={() => {
                  const d = new Date();
                  d.setDate(d.getDate() + 3);
                  onChange(d.toISOString());
                  setOpen(false);
                }}
                className="text-[11px] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
              >
                ۳ روز دیگر
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
