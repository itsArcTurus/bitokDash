"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Download, FileText, History, Printer } from "lucide-react";
import { useApp } from "@/components/providers/app-context";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatJalali, toPersianDigits } from "@/lib/jalali";

const ACTION_LABELS: Record<string, string> = {
  "task.created": "ایجاد تسک",
  "task.completed": "تکمیل تسک",
  "task.cancelled": "لغو تسک",
  "task.reassigned": "تغییر مسئول تسک",
  "task.assigned": "واگذاری تسک",
  "task.resumed": "ازسرگیری تسک",
  "task.remove": "حذف امن تسک",
  "task.restore": "بازیابی تسک",
  "task.request_created": "درخواست وقفه / انصراف",
  "task.request_resolved": "تعیین تکلیف درخواست",
  "circle.created": "ایجاد دایره / رویداد",
  "circle.updated": "ویرایش دایره / رویداد",
  "circle.completed": "تکمیل رویداد",
  "circle.archived": "آرشیو رویداد",
  "member.added": "افزودن عضو به دایره",
  "member.left": "خروج عضو از دایره",
  "role.created": "ساخت نقش کاری",
  "role.updated": "ویرایش نقش / منتور",
  "role.member_added": "افزودن عضو به نقش",
  "role.member_removed": "حذف عضو از نقش",
  "collaboration.created": "ثبت همکاری بین‌بیتی",
  "meeting.created": "ثبت جلسه",
  "meeting.deleted": "حذف جلسه",
  "term.started": "شروع دوره جدید",
  "invite.created": "ساخت لینک دعوت",
  "invite.redeemed": "عضویت با لینک دعوت",
};

interface AuditLogItem {
  id: string;
  entityType: string;
  entityId: string;
  action: string;
  metadataJson: string;
  createdAt: string;
  actorName: string;
}

interface CouncilSummaryReport {
  termName: string;
  generatedAtJalali: string;
  scopeLabel?: string;
  summary: {
    total: number;
    completed: number;
    open: number;
    blocked: number;
    overdue: number;
  };
}

export default function ReportsPage() {
  const { me, selectedTermId } = useApp();
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [council, setCouncil] = useState<CouncilSummaryReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionFilter, setActionFilter] = useState("");

  useEffect(() => {
    if (!selectedTermId) return;
    setLoading(true);
    Promise.all([
      fetch("/api/reports/audit", { cache: "no-store" }).then((r) =>
        r.ok ? r.json() : { logs: [] }
      ),
      fetch(
        `/api/reports/council?termId=${encodeURIComponent(selectedTermId)}`,
        { cache: "no-store" }
      ).then((r) => (r.ok ? r.json() : { report: null })),
    ])
      .then(([aData, cData]) => {
        setLogs(aData.logs ?? []);
        setCouncil(cData.report ?? null);
      })
      .finally(() => setLoading(false));
  }, [selectedTermId]);

  const exportCsv = async () => {
    const [evRes, stRes] = await Promise.all([
      fetch("/api/tasks?termId="+encodeURIComponent(selectedTermId??""), { cache: "no-store" }),
      fetch("/api/standalone-tasks?termId="+encodeURIComponent(selectedTermId??""), { cache: "no-store" }),
    ]);
    const evRows = evRes.ok ? (await evRes.json()).tasks ?? [] : [];
    const stRows = stRes.ok ? (await stRes.json()).tasks ?? [] : [];
    const combined = [
      ...evRows.map((t: { title: string; eventTitle?: string; assigneeName?: string | null; status: string; dueAt?: string | null }) => ({
        title: t.title,
        scope: t.eventTitle || "رویداد",
        assigneeName: t.assigneeName ?? "بدون مسئول",
        status: t.status,
        dueAt: t.dueAt ?? null,
      })),
      ...stRows.map((t: { title: string; bitTitle?: string; assigneeName?: string | null; status: string; dueAt?: string | null }) => ({
        title: t.title,
        scope: t.bitTitle || "تسک تکی",
        assigneeName: t.assigneeName ?? "بدون مسئول",
        status: t.status,
        dueAt: t.dueAt ?? null,
      })),
    ];
    const header = ["عنوان", "محدوده / رویداد", "مسئول", "وضعیت", "موعد"];
    const csvLines = [
      header.join(","),
      ...combined.map((t) =>
        [
          `"${String(t.title).replace(/"/g, '""')}"`,
          `"${String(t.scope).replace(/"/g, '""')}"`,
          `"${String(t.assigneeName).replace(/"/g, '""')}"`,
          `"${t.status}"`,
          `"${formatJalali(t.dueAt, "numeric")}"`,
        ].join(",")
      ),
    ];
    const blob = new Blob(["\uFEFF" + csvLines.join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `bitok-report-${me?.association.slug || "export"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const filteredLogs = actionFilter
    ? logs.filter((l) => l.action === actionFilter)
    : logs;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[var(--ink-primary)]">
            گزارش‌های دوره‌ای شورا و تاریخچه تغییرات
          </h1>
          <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
            ثبت خودکار تمام اقدامات مهم برای شفافیت و خروجی آماده جلسات شورا یا دانشگاه
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={exportCsv}>
            <Download className="h-4 w-4" strokeWidth={1.75} />
            <span>خروجی CSV تسک‌ها</span>
          </Button>
          <Link href="/reports/council-print">
            <Button>
              <Printer className="h-4 w-4" strokeWidth={1.75} />
              <span>گزارش شورا (چاپ / PDF)</span>
            </Button>
          </Link>
        </div>
      </div>

      {loading ? (
        <Skeleton className="h-80 rounded-2xl" />
      ) : (
        <>
          {council && (
            <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FileText className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.75} />
                  <h2 className="text-sm font-bold">
                    خلاصه دوره {council.termName}
                    {council.scopeLabel ? ` · ${council.scopeLabel}` : ""}
                  </h2>
                </div>
                <span className="text-xs text-[var(--ink-muted)] tabular-nums">
                  تاریخ گزارش: {council.generatedAtJalali}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-center">
                {[
                  { label: "کل تسک‌ها", value: council.summary.total },
                  { label: "تکمیل‌شده", value: council.summary.completed },
                  { label: "باز", value: council.summary.open },
                  { label: "متوقف‌شده", value: council.summary.blocked },
                  { label: "عقب‌افتاده", value: council.summary.overdue },
                ].map((s) => (
                  <div
                    key={s.label}
                    className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3"
                  >
                    <div className="text-lg font-bold tabular-nums">
                      {toPersianDigits(s.value)}
                    </div>
                    <div className="text-[11px] text-[var(--ink-muted)]">
                      {s.label}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] px-5 py-3.5">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-[var(--ink-muted)]" strokeWidth={1.75} />
                <h2 className="text-sm font-bold">تاریخچه تغییرات (Audit Log)</h2>
              </div>
              <select
                value={actionFilter}
                onChange={(e) => setActionFilter(e.target.value)}
                className="h-8 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs"
              >
                <option value="">همه رویدادها</option>
                {Object.entries(ACTION_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>

            <div className="divide-y divide-[var(--border-hairline)]">
              {filteredLogs.length === 0 ? (
                <div className="p-8 text-center text-xs text-[var(--ink-muted)]">
                  موردی ثبت نشده است.
                </div>
              ) : (
                filteredLogs.map((log) => {
                  let meta: Record<string, string | undefined> = {};
                  try {
                    meta = JSON.parse(log.metadataJson || "{}");
                  } catch {
                    meta = {};
                  }
                  return (
                    <div
                      key={log.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span className="font-semibold text-[var(--ink-primary)]">
                          {log.actorName}
                        </span>
                        <span className="rounded-md bg-[var(--bg-recessed)] px-2 py-0.5 text-[11px] text-[var(--ink-muted)]">
                          {ACTION_LABELS[log.action] ?? log.action}
                        </span>
                        {(meta.title || meta.name || meta.label) && (
                          <span className="text-[var(--ink-primary)] truncate max-w-md">
                            «{meta.title || meta.name || meta.label}»
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-[var(--ink-subtle)] tabular-nums">
                        {formatJalali(log.createdAt, "long")}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
