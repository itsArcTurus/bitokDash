"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Printer } from "lucide-react";
import { useApp } from "@/components/providers/app-context";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { toPersianDigits } from "@/lib/jalali";

interface CouncilReportFull {
  associationName: string;
  termName: string;
  generatedAtJalali: string;
  scopeLabel?: string;
  summary: {
    total: number;
    completed: number;
    open: number;
    blocked: number;
    cancelled: number;
    overdue: number;
  };
  bitSummaries: Array<{
    name: string;
    total: number;
    completed: number;
    active: number;
    progress: number;
  }>;
  eventSummaries: Array<{
    name: string;
    total: number;
    completed: number;
    progress: number;
  }>;
  highlights: Array<{
    title: string;
    bitName: string;
    completedAtJalali: string;
  }>;
  bottlenecks: Array<{
    title: string;
    bitName: string;
    reason: string;
  }>;
}

export default function CouncilPrintPage() {
  const { selectedTermId } = useApp();
  const [report, setReport] = useState<CouncilReportFull | null>(null);

  useEffect(() => {
    if (!selectedTermId) return;
    fetch(
      `/api/reports/council?termId=${encodeURIComponent(selectedTermId)}`,
      { cache: "no-store" }
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setReport(d?.report ?? null));
  }, [selectedTermId]);

  if (!report) return <Skeleton className="h-96 rounded-2xl" />;

  return (
    <div className="space-y-6">
      <div className="no-print flex items-center justify-between gap-3">
        <Link
          href="/reports"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
        >
          <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
          <span>بازگشت به گزارش‌ها</span>
        </Link>
        <Button onClick={() => window.print()}>
          <Printer className="h-4 w-4" strokeWidth={1.75} />
          <span>چاپ یا ذخیره به‌صورت PDF</span>
        </Button>
      </div>

      <article className="print-only-clean rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 space-y-8">
        <header className="border-b border-[var(--border-hairline)] pb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[var(--ink-primary)]">
              گزارش عملکرد دوره‌ای {report.associationName}
            </h1>
            <p className="mt-1 text-sm text-[var(--ink-muted)]">
              دوره: {report.termName}
            </p>
          </div>
          <div className="text-xs text-[var(--ink-muted)] tabular-nums">
            تاریخ تنظیم: {report.generatedAtJalali}
          </div>
        </header>

        <section>
          <h2 className="text-base font-bold mb-3">
            {report.scopeLabel || "خلاصه وضعیت محدوده دسترسی"}
          </h2>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-3 text-center">
            {[
              { label: "کل تسک‌ها", value: report.summary.total },
              { label: "تکمیل‌شده", value: report.summary.completed },
              { label: "در حال اجرا", value: report.summary.open },
              { label: "متوقف‌شده", value: report.summary.blocked },
              { label: "لغوشده", value: report.summary.cancelled },
              { label: "عقب‌افتاده", value: report.summary.overdue },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-xl border border-[var(--border-hairline)] p-3"
              >
                <div className="text-lg font-bold tabular-nums">
                  {toPersianDigits(item.value)}
                </div>
                <div className="text-[11px] text-[var(--ink-muted)]">
                  {item.label}
                </div>
              </div>
            ))}
          </div>
        </section>

        {report.bitSummaries.length > 0 && (
          <section>
            <h2 className="text-base font-bold mb-3">وضعیت بیت‌های مجاز</h2>
            <table className="w-full text-right text-xs border border-[var(--border-hairline)]">
              <thead className="bg-[var(--bg-recessed)]/60">
                <tr>
                  <th className="p-2.5 border-b border-[var(--border-hairline)]">بیت</th>
                  <th className="p-2.5 border-b border-[var(--border-hairline)]">کل تسک‌ها</th>
                  <th className="p-2.5 border-b border-[var(--border-hairline)]">تکمیل‌شده</th>
                  <th className="p-2.5 border-b border-[var(--border-hairline)]">باز</th>
                  <th className="p-2.5 border-b border-[var(--border-hairline)]">درصد پیشرفت</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)] tabular-nums">
                {report.bitSummaries.map((b) => (
                  <tr key={b.name}>
                    <td className="p-2.5 font-semibold">{b.name}</td>
                    <td className="p-2.5">{toPersianDigits(b.total)}</td>
                    <td className="p-2.5">{toPersianDigits(b.completed)}</td>
                    <td className="p-2.5">{toPersianDigits(b.active)}</td>
                    <td className="p-2.5 font-bold">{toPersianDigits(b.progress)}٪</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        {report.eventSummaries.length > 0 && (
          <section>
            <h2 className="text-base font-bold mb-3">پیشرفت رویدادها و برنامه‌ها</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {report.eventSummaries.map((e) => (
                <div
                  key={e.name}
                  className="rounded-xl border border-[var(--border-hairline)] p-3 flex items-center justify-between text-xs tabular-nums"
                >
                  <span className="font-semibold">{e.name}</span>
                  <span>
                    {toPersianDigits(e.completed)} از {toPersianDigits(e.total)} (
                    {toPersianDigits(e.progress)}٪)
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <section>
            <h2 className="text-base font-bold mb-2.5">دستاوردها و تسک‌های تکمیل‌شده</h2>
            <ul className="space-y-1.5 text-xs list-disc pr-4">
              {report.highlights.map((h, idx) => (
                <li key={idx}>
                  <span className="font-medium">{h.title}</span>{" "}
                  <span className="text-[var(--ink-muted)]">
                    ({h.bitName} — {h.completedAtJalali})
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <section>
            <h2 className="text-base font-bold mb-2.5">گلوگاه‌ها و موانع نیازمند تصمیم شورا</h2>
            {report.bottlenecks.length === 0 ? (
              <p className="text-xs text-[var(--ink-muted)]">
                گلوگاه متوقف‌شده‌ای وجود ندارد.
              </p>
            ) : (
              <ul className="space-y-1.5 text-xs list-disc pr-4">
                {report.bottlenecks.map((b, idx) => (
                  <li key={idx}>
                    <span className="font-medium">{b.title}</span>{" "}
                    <span className="text-[var(--ink-muted)]">
                      ({b.bitName}) — {b.reason}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </article>
    </div>
  );
}
