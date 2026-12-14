import jalaali from "jalaali-js";

const PERSIAN_DIGITS = ["۰", "۱", "۲", "۳", "۴", "۵", "۶", "۷", "۸", "۹"];

export const JALALI_MONTH_NAMES = [
  "فروردین",
  "اردیبهشت",
  "خرداد",
  "تیر",
  "مرداد",
  "شهریور",
  "مهر",
  "آبان",
  "آذر",
  "دی",
  "بهمن",
  "اسفند",
] as const;

export const JALALI_WEEKDAY_SHORT = [
  "ش",
  "ی",
  "د",
  "س",
  "چ",
  "پ",
  "ج",
] as const;

export function toPersianDigits(value: string | number): string {
  return String(value).replace(/\d/g, (d) => PERSIAN_DIGITS[Number(d)]);
}

export function toJalaliDate(input: string | Date): {
  jy: number;
  jm: number;
  jd: number;
} {
  const date = typeof input === "string" ? new Date(input) : input;
  return jalaali.toJalaali(
    date.getFullYear(),
    date.getMonth() + 1,
    date.getDate()
  );
}

export function formatJalali(
  input: string | Date | null | undefined,
  mode: "long" | "short" | "numeric" = "long"
): string {
  if (!input) return "—";
  const date = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(date.getTime())) return "—";
  const { jy, jm, jd } = toJalaliDate(date);
  if (mode === "numeric") {
    const mm = String(jm).padStart(2, "0");
    const dd = String(jd).padStart(2, "0");
    return toPersianDigits(`${jy}/${mm}/${dd}`);
  }
  if (mode === "short") {
    return `${toPersianDigits(jd)} ${JALALI_MONTH_NAMES[jm - 1]}`;
  }
  return `${toPersianDigits(jd)} ${JALALI_MONTH_NAMES[jm - 1]} ${toPersianDigits(jy)}`;
}

function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function formatRelativeJalali(
  deadline: string | Date | null | undefined,
  nowInput: Date = new Date()
): {
  label: string;
  tone: "overdue" | "soon" | "normal" | "none";
  isOverdue: boolean;
  daysDiff: number;
} {
  if (!deadline) {
    return { label: "بدون ددلاین", tone: "none", isOverdue: false, daysDiff: 9999 };
  }
  const targetDate = typeof deadline === "string" ? new Date(deadline) : deadline;
  if (Number.isNaN(targetDate.getTime())) {
    return { label: "بدون ددلاین", tone: "none", isOverdue: false, daysDiff: 9999 };
  }

  const today = startOfLocalDay(nowInput);
  const target = startOfLocalDay(targetDate);
  const daysDiff = Math.round(
    (target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
  );

  if (daysDiff < 0) {
    const abs = Math.abs(daysDiff);
    return {
      label: abs === 1 ? "دیروز" : `${toPersianDigits(abs)} روز گذشته`,
      tone: "overdue",
      isOverdue: true,
      daysDiff,
    };
  }
  if (daysDiff === 0) {
    return { label: "امروز", tone: "soon", isOverdue: false, daysDiff: 0 };
  }
  if (daysDiff === 1) {
    return { label: "فردا", tone: "soon", isOverdue: false, daysDiff: 1 };
  }
  if (daysDiff <= 2) {
    return {
      label: `${toPersianDigits(daysDiff)} روز مانده`,
      tone: "soon",
      isOverdue: false,
      daysDiff,
    };
  }
  return {
    label: `${toPersianDigits(daysDiff)} روز مانده`,
    tone: "normal",
    isOverdue: false,
    daysDiff,
  };
}

export function parseJalaliToISO(
  jy: number,
  jm: number,
  jd: number,
  hour = 14
): string {
  const { gy, gm, gd } = jalaali.toGregorian(jy, jm, jd);
  const d = new Date(gy, gm - 1, gd, hour, 0, 0, 0);
  return d.toISOString();
}

export interface JalaliCalendarCell {
  jy: number;
  jm: number;
  jd: number;
  isoDate: string; // YYYY-MM-DD local
  inCurrentMonth: boolean;
}

export function getJalaliMonthGrid(jy: number, jm: number): JalaliCalendarCell[] {
  const monthLen = jalaali.jalaaliMonthLength(jy, jm);
  const firstGreg = jalaali.toGregorian(jy, jm, 1);
  const firstDate = new Date(firstGreg.gy, firstGreg.gm - 1, firstGreg.gd);
  // JS getDay(): 0=Sun..6=Sat. Saturday-first index: (getDay() + 1) % 7
  const startWeekday = (firstDate.getDay() + 1) % 7;

  const cells: JalaliCalendarCell[] = [];

  // Previous month padding
  const prevJm = jm === 1 ? 12 : jm - 1;
  const prevJy = jm === 1 ? jy - 1 : jy;
  const prevLen = jalaali.jalaaliMonthLength(prevJy, prevJm);
  for (let i = startWeekday - 1; i >= 0; i--) {
    const jd = prevLen - i;
    const g = jalaali.toGregorian(prevJy, prevJm, jd);
    cells.push({
      jy: prevJy,
      jm: prevJm,
      jd,
      isoDate: `${g.gy}-${String(g.gm).padStart(2, "0")}-${String(g.gd).padStart(2, "0")}`,
      inCurrentMonth: false,
    });
  }

  // Current month
  for (let jd = 1; jd <= monthLen; jd++) {
    const g = jalaali.toGregorian(jy, jm, jd);
    cells.push({
      jy,
      jm,
      jd,
      isoDate: `${g.gy}-${String(g.gm).padStart(2, "0")}-${String(g.gd).padStart(2, "0")}`,
      inCurrentMonth: true,
    });
  }

  // Next month padding to complete rows of 7
  const nextJm = jm === 12 ? 1 : jm + 1;
  const nextJy = jm === 12 ? jy + 1 : jy;
  let nextJd = 1;
  while (cells.length % 7 !== 0) {
    const g = jalaali.toGregorian(nextJy, nextJm, nextJd);
    cells.push({
      jy: nextJy,
      jm: nextJm,
      jd: nextJd,
      isoDate: `${g.gy}-${String(g.gm).padStart(2, "0")}-${String(g.gd).padStart(2, "0")}`,
      inCurrentMonth: false,
    });
    nextJd++;
  }

  return cells;
}

export function getJalaliMonthLength(jy: number, jm: number): number {
  return jalaali.jalaaliMonthLength(jy, jm);
}

export function toLocalDateKey(input: string | Date): string {
  const d = typeof input === "string" ? new Date(input) : input;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
