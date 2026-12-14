import { describe, it, expect } from "vitest";
import {
  toPersianDigits,
  toJalaliDate,
  formatJalali,
  formatRelativeJalali,
  getJalaliMonthGrid,
  parseJalaliToISO,
} from "@/lib/jalali";

describe("Jalali (Shamsi) utilities", () => {
  it("converts ASCII digits to Persian digits", () => {
    expect(toPersianDigits("1405/09/24")).toBe("۱۴۰۵/۰۹/۲۴");
    expect(toPersianDigits(42)).toBe("۴۲");
  });

  it("converts Gregorian ISO date to accurate Jalali date", () => {
    // 2026-03-21 is 1405/01/01 (Nowruz 1405)
    const j = toJalaliDate("2026-03-21T12:00:00.000Z");
    expect(j).toEqual({ jy: 1405, jm: 1, jd: 1 });
    expect(formatJalali("2026-03-21T12:00:00.000Z")).toBe("۱ فروردین ۱۴۰۵");
  });

  it("produces human relative Persian labels and overdue status", () => {
    const now = new Date("2026-12-15T10:00:00.000Z");
    expect(formatRelativeJalali("2026-12-15T18:00:00.000Z", now)).toMatchObject({
      label: "امروز",
      tone: "soon",
      isOverdue: false,
      daysDiff: 0,
    });
    expect(formatRelativeJalali("2026-12-16T12:00:00.000Z", now)).toMatchObject({
      label: "فردا",
      tone: "soon",
      isOverdue: false,
      daysDiff: 1,
    });
    expect(formatRelativeJalali("2026-12-13T12:00:00.000Z", now)).toMatchObject({
      label: "۲ روز گذشته",
      tone: "overdue",
      isOverdue: true,
      daysDiff: -2,
    });
    expect(formatRelativeJalali("2026-12-20T12:00:00.000Z", now)).toMatchObject({
      label: "۵ روز مانده",
      tone: "normal",
      isOverdue: false,
      daysDiff: 5,
    });
    expect(formatRelativeJalali(null, now)).toMatchObject({
      label: "بدون ددلاین",
      tone: "none",
      isOverdue: false,
    });
  });

  it("builds a complete Saturday-first Jalali month grid and round-trips Jalali to ISO", () => {
    const grid = getJalaliMonthGrid(1405, 1);
    expect(grid.length).toBeGreaterThanOrEqual(35);
    expect(grid.filter((c) => c.inCurrentMonth).length).toBe(31);
    const iso = parseJalaliToISO(1405, 1, 1);
    expect(toJalaliDate(iso)).toEqual({ jy: 1405, jm: 1, jd: 1 });
  });
});
