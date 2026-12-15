"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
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
  fullWidth?: boolean;
}

export function JalaliDatePicker({
  value,
  onChange,
  placeholder = "انتخاب ددلاین",
  compact = false,
  fullWidth = false,
}: JalaliDatePickerProps) {
  const initialJ = useMemo(
    () => toJalaliDate(value || new Date()),
    [value]
  );
  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(initialJ.jy);
  const [viewMonth, setViewMonth] = useState(initialJ.jm);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(
    null
  );

  const triggerRef = useRef<HTMLButtonElement>(null);

  const cells = useMemo(
    () => getJalaliMonthGrid(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const selectedJ = value ? toJalaliDate(value) : null;

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const popoverWidth = 264;
    const popoverHeight = 310;
    const margin = 8;

    let left = rect.right - popoverWidth;
    if (left < margin) {
      left = Math.min(rect.left, window.innerWidth - popoverWidth - margin);
    }
    if (left + popoverWidth > window.innerWidth - margin) {
      left = window.innerWidth - popoverWidth - margin;
    }

    const spaceBelow = window.innerHeight - rect.bottom;
    const top =
      spaceBelow < popoverHeight + margin && rect.top > popoverHeight + margin
        ? rect.top - popoverHeight - 6
        : rect.bottom + 6;

    setCoords({ top: Math.max(margin, top), left: Math.max(margin, left) });
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [open, updatePosition]);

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
    <div className={`relative ${fullWidth ? "w-full" : "inline-block"}`}>
      <div className={`flex items-center gap-1.5 ${fullWidth ? "w-full" : ""}`}>
        <button
          ref={triggerRef}
          type="button"
          onClick={() => setOpen((o) => !o)}
          className={`inline-flex items-center justify-between gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-primary)] hover:bg-[var(--bg-recessed)] transition-colors cursor-pointer ${
            fullWidth ? "w-full" : ""
          } ${compact ? "h-8 px-2.5 text-xs" : "h-9 px-3 text-xs"}`}
        >
          <span className="inline-flex items-center gap-1.5 truncate">
            <Calendar
              className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]"
              strokeWidth={1.75}
            />
            <span className="tabular-nums truncate">
              {value ? formatJalali(value, "short") : placeholder}
            </span>
          </span>
        </button>
        {value && (
          <button
            type="button"
            onClick={() => onChange(null)}
            aria-label="پاک کردن تاریخ"
            className="shrink-0 rounded-md p-1.5 text-[var(--ink-muted)] hover:bg-[var(--bg-recessed)] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>
        )}
      </div>

      {open &&
        coords &&
        typeof document !== "undefined" &&
        createPortal(
          <>
            <div
              className="fixed inset-0 z-[70]"
              onClick={() => setOpen(false)}
            />
            <div
              style={{ top: coords.top, left: coords.left }}
              className="fixed z-[80] w-[264px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 shadow-2xl"
            >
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
          </>,
          document.body
        )}
    </div>
  );
}