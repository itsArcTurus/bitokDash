"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import {
  AlertTriangle,
  ArrowUpLeft,
  Check,
  Circle,
  Clock,
  GitBranch,
  MapPin,
  Sparkles,
} from "lucide-react";
import { useApp } from "@/components/providers/app-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DashboardSkeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { HomeRequest } from "@/components/tasks/home-request";
import { TaskDetailDrawer } from "@/components/tasks/task-detail-drawer";
import { ROLE_LABELS, TASK_STATUS_META } from "@/lib/constants";
import {
  formatJalali,
  toPersianDigits,
} from "@/lib/jalali";
import type { HomeData } from "@/lib/system-home";

const ROLE_VIEW_LABELS = {
  secretary: ROLE_LABELS.secretary,
  head: "هد بیت",
  coordinator: ROLE_LABELS.coordinator,
  bit_member: ROLE_LABELS.member,
  mentor: ROLE_LABELS.mentor,
  association_member: ROLE_LABELS.association_member,
};

const progressBadge = "bg-[var(--bg-recessed)] text-emerald-700 border-[var(--border-hairline)] dark:text-emerald-400";
const progressBar = "bg-emerald-600/80 dark:bg-emerald-500/80";

function formatTimeFa(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return toPersianDigits(`${hh}:${mm}`);
}

export default function HomePage() {
  const router = useRouter();
  const { me, selectedTermId } = useApp();
  const { showToast } = useToast();

  const scope = JSON.stringify([me?.user.id, selectedTermId]);
  const [result, setResult] = useState<{ scope: string; data: HomeData | null }>();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const requestId = React.useRef(0);
  const data = result?.scope === scope ? result.data : undefined;
  const [allAttention, setAllAttention] = useState(false);
  const [reviewId, setReviewId] = useState<string | null>(null);
  const [focusedTaskId, setFocusedTaskId] = useState<string | null>(null);
  const [rsvpPendingId, setRsvpPendingId] = useState<string | null>(null);

  const loadHome = useCallback(async () => {
    const id = ++requestId.current;
    const query = selectedTermId ? "?termId=" + encodeURIComponent(selectedTermId) : "";
    try {
      const res = await fetch("/api/home" + query, { cache: "no-store" });
      if (!res.ok) throw new Error();
      const data: HomeData = await res.json();
      if (id === requestId.current) setResult({ scope, data });
    } catch {
      if (id === requestId.current) setResult({ scope, data: null });
    }
  }, [scope, selectedTermId]);

  useEffect(() => {
    setFocusedTaskId(null);
    setReviewId(null);
    setAllAttention(false);
    void loadHome();
  }, [loadHome]);

  useEffect(() => {
    const onDataChanged = () => loadHome();
    window.addEventListener("bitok:data-changed", onDataChanged);
    return () => window.removeEventListener("bitok:data-changed", onDataChanged);
  }, [loadHome]);

  const completeTask = async (id: string) => {
    if (pendingId) return;
    setPendingId(id);
    try {
      const work = data?.upcomingTasks.find(t => t.id === id && t.workId);
      const res = work ? await fetch("/api/standalone-tasks", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ taskId: work.workId, action: { complete: work.stepId } }),
      }) : await fetch("/api/tasks/" + encodeURIComponent(id) + "/complete", { method: "POST" });
      if (!res.ok) {
        const error = await res.json().catch(() => ({}));
        showToast(error.error || "تکمیل تسک ناموفق بود.", "error");
        return;
      }
      setFocusedTaskId(current => current === id ? null : current);
      showToast("تسک تکمیل شد.", "success");
      window.dispatchEvent(new Event("bitok:data-changed"));
      await loadHome();
    } catch {
      showToast("ارتباط با سامانه برقرار نشد.", "error");
    } finally {
      setPendingId(null);
    }
  };

  const quickAcceptMeeting = async (meetingId: string) => {
    setRsvpPendingId(meetingId);
    try {
      const res = await fetch(`/api/meetings/${meetingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rsvpStatus: "accepted" }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        showToast(d.error || "ثبت تایید حضور ناموفق بود.", "error");
        return;
      }
      showToast("حضور شما در جلسه ثبت شد.", "success");
      window.dispatchEvent(new Event("bitok:data-changed"));
    } catch {
      showToast("ثبت تأیید حضور ناموفق بود.", "error");
    } finally {
      setRsvpPendingId(null);
    }
  };

  if (data === undefined) return <DashboardSkeleton />;
  if (!data) return (
    <div role="alert" className="space-y-3 p-5 text-center text-sm">
      <p>اطلاعات خانه بارگذاری نشد.</p>
      <Button onClick={loadHome}>تلاش دوباره</Button>
    </div>
  );

  const hasBits = data.managedBits.length > 0;
  const col1Span = hasBits ? "lg:col-span-4" : "lg:col-span-5";
  const col2Span = hasBits ? "lg:col-span-5" : "lg:col-span-7";
  const focusedTask = [...data.upcomingTasks, ...data.attentionTasks, ...(data.mentorPanel?.attentionTasks ?? []),
    ...data.myEvents.map(e => e.nextCriticalTask)].find(t => t?.id === focusedTaskId);
  const attention = [...data.attentionTasks, ...(data.mentorPanel?.attentionTasks ?? [])];
  const cards = allAttention ? attention : data.attentionTasks.slice(0, 3);
  const review = attention.find(t => t.request?.id === reviewId);
  const selectedTerm = me?.terms.find(t => t.id === selectedTermId);

  const hasTodayMeetings = data.todayMeetings.length > 0;
  const displayedMeetings = hasTodayMeetings
    ? data.todayMeetings
    : data.upcomingMeetings.slice(0, 2);

  return (
    <div className="space-y-6">
      {/* Minimal Borderless Greeting Header */}
      <header className="flex flex-wrap items-center justify-between gap-4 pt-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-xl font-bold tracking-tight text-[var(--ink-primary)]">
            سلام{me?.user.fullName ? `، ${me.user.fullName}` : ""}
          </h1>
          <Badge className="bg-[var(--bg-recessed)] text-[var(--ink-muted)] border-[var(--border-hairline)]">
            {ROLE_VIEW_LABELS[data.roleView]}
          </Badge>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-xs text-[var(--ink-muted)] tabular-nums">
            امروز {formatJalali(new Date(), "long")}
            {selectedTerm ? ` · ${selectedTerm.name}` : ""}
          </p>
          {data.canCreate && (
            <Link
              href="/tasks"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 h-8 text-xs font-bold text-white shadow-xs hover:opacity-95 transition-opacity"
            >
              <Sparkles className="h-3.5 w-3.5" strokeWidth={2} />
              <span>ساخت پروژه / تسک</span>
            </Link>
          )}
        </div>
      </header>

      {/* Prominent "نیازمند توجه" Banner for Cross-Bit & Unassigned Tasks */}
      {(allAttention || cards.length > 0) && (
        <section className="rounded-xl border border-amber-500/35 bg-amber-500/6 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-amber-500/20 text-amber-700 dark:text-amber-300">
                <AlertTriangle className="h-3.5 w-3.5" strokeWidth={2} />
              </span>
              <h2 className="text-xs font-bold text-[var(--ink-primary)]">
                نیازمند توجه ({toPersianDigits(attention.length)})
              </h2>
            </div>
            <button type="button" onClick={() => setAllAttention(!allAttention)}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent)] hover:underline"
            >
              <span>{allAttention ? "بازگشت به خانه" : "همه موارد"}</span>
              <ArrowUpLeft className="h-3 w-3" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {!cards.length && <p className="text-sm text-[var(--ink-muted)]">موردی برای پیگیری باقی نمانده است.</p>}
            {cards.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => t.request ? setReviewId(t.request.id) : setFocusedTaskId(t.id)}
                className="text-right rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 hover:border-amber-500/50 transition-colors cursor-pointer space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300">
                    {t.request?.canReview ? "بررسی" : "نیازمند توجه"} · {t.attentionReason}
                  </span>
                  <span
                    className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium"
                    style={{
                      borderColor: `${t.bitColor}44`,
                      backgroundColor: `${t.bitColor}14`,
                    }}
                  >
                    {t.bitName}
                  </span>
                </div>
                <p className="text-xs font-bold text-[var(--ink-primary)] truncate">
                  {t.title}
                </p>
                {t.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {t.tags.map((tg) => (
                      <span
                        key={tg.id}
                        className="rounded-md bg-[var(--bg-recessed)] px-1.5 py-0.5 text-[10px] text-[var(--ink-muted)]"
                      >
                        #{tg.name}
                      </span>
                    ))}
                  </div>
                )}
              </button>
            ))}
          </div>
        </section>
      )}

      {!allAttention && <>
      {/* Mentor Team Monitoring & Member Awareness */}
      {data.mentorPanel && (
        <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-3">
            <div className="flex items-center gap-2">
              <h2 className="text-xs font-bold text-[var(--ink-primary)]">
                راهبری تیم منتور
              </h2>
              <div className="flex flex-wrap gap-1">
                {data.mentorPanel.subSectionNames.map((name) => (
                  <span
                    key={name}
                    className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent)]"
                  >
                    {name}
                  </span>
                ))}
              </div>
            </div>
            <span className="text-[11px] text-[var(--ink-muted)] tabular-nums">
              {toPersianDigits(data.mentorPanel.totalActive)} تسک فعال
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 space-y-2">
              <h3 className="text-[11px] font-semibold text-[var(--ink-muted)]">
                نیازمند پیگیری ({toPersianDigits(data.mentorPanel.attentionTasks.length)})
                <button className="mx-3 text-[var(--accent)]" onClick={() => setAllAttention(true)}>همه موارد</button>
              </h3>
              {data.mentorPanel.attentionTasks.length === 0 ? (
                <p className="text-xs text-[var(--ink-subtle)] py-3">
                  مورد دیگری برای پیگیری وجود ندارد.
                </p>
              ) : (
                <div className="divide-y divide-[var(--border-hairline)]">
                  {data.mentorPanel.attentionTasks.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setFocusedTaskId(t.id)}
                      className="w-full py-2.5 flex items-center justify-between gap-2 text-right hover:bg-[var(--bg-hover)]/50 rounded-lg px-2 cursor-pointer transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[var(--ink-primary)] truncate">
                          {t.title}
                        </div>
                        <div className="text-[11px] text-[var(--ink-muted)] tabular-nums">
                          {t.assigneeName ?? "بدون مسئول"} · {t.relativeDeadline.label}
                        </div>
                      </div>
                      <Badge className="bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/25 shrink-0">
                        {t.attentionReason}
                      </Badge>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="lg:col-span-5 space-y-2 border-t lg:border-t-0 lg:border-r border-[var(--border-hairline)] pt-3 lg:pt-0 lg:pr-4">
              <h3 className="text-[11px] font-semibold text-[var(--ink-muted)]">
                وضعیت اعضای تیم
              </h3>
              {data.mentorPanel.memberAwareness.length === 0 ? (
                <p className="text-xs text-[var(--ink-subtle)] py-3">
                  تسک واگذارشده‌ای در این زیربخش نیست.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {data.mentorPanel.memberAwareness.map((mem) => (
                    <div
                      key={mem.userId}
                      className="flex items-center justify-between gap-2 rounded-lg bg-[var(--bg-canvas)] px-3 py-2 text-xs tabular-nums"
                    >
                      <span className="font-medium text-[var(--ink-primary)] truncate">
                        {mem.fullName}
                      </span>
                      <div className="flex items-center gap-2 text-[11px] text-[var(--ink-muted)] shrink-0">
                        <span>{toPersianDigits(mem.activeCount)} فعال</span>
                        {mem.overdueCount > 0 && (
                          <span className="text-rose-600 dark:text-rose-400 font-semibold">
                            {toPersianDigits(mem.overdueCount)} تأخیر
                          </span>
                        )}
                        {mem.blockedCount > 0 && (
                          <span className="text-amber-600 dark:text-amber-400 font-semibold">
                            {toPersianDigits(mem.blockedCount)} متوقف
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Strict Role-Aware Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Column 1: Daily Agenda */}
        <section
          className={`${col1Span} rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-6`}
        >
          <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
            <h2 className="text-sm font-bold text-[var(--ink-primary)]">
              برنامه امروز من
            </h2>
            <span className="text-[11px] text-[var(--ink-muted)] tabular-nums">
              {toPersianDigits(data.todayMeetings.length)} جلسه ·{" "}
              {toPersianDigits(data.upcomingTasks.length)} تسک
            </span>
          </div>

          {/* Sub-section 1: Today's Meetings */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-[var(--ink-muted)]">
                {hasTodayMeetings ? "جلسات امروز" : "نزدیک‌ترین جلسه پیش‌رو"}
              </h3>
              <Link
                href="/meetings"
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--ink-muted)] hover:text-[var(--accent)] transition-colors"
              >
                <span>همه جلسات</span>
                <ArrowUpLeft className="h-3 w-3" strokeWidth={1.75} />
              </Link>
            </div>

            {displayedMeetings.length === 0 ? (
              <div className="py-4 text-center text-xs text-[var(--ink-subtle)]">
                جلسه‌ای برای امروز یا روزهای نزدیک ثبت نشده است.
              </div>
            ) : (
              <div className="divide-y divide-[var(--border-hairline)]">
                {displayedMeetings.map((m) => (
                  <div key={m.id} className="py-3 first:pt-0 last:pb-0 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <Link
                        href="/meetings"
                        className="text-[13px] font-medium text-[var(--ink-primary)] hover:text-[var(--accent)] transition-colors truncate"
                      >
                        {m.title}
                      </Link>
                      {m.myStatus === "invited" && (
                        <Button
                          size="sm"
                          variant="secondary"
                          loading={rsvpPendingId === m.id}
                          onClick={() => quickAcceptMeeting(m.id)}
                          className="h-6 px-2 text-[11px] shrink-0"
                        >
                          <Check className="h-3 w-3" strokeWidth={2} />
                          <span>تایید حضور</span>
                        </Button>
                      )}
                      {m.myStatus === "accepted" && (
                        <Badge className="bg-[var(--bg-recessed)] text-emerald-700 border-[var(--border-hairline)] dark:text-emerald-400 text-[10px] shrink-0">
                          تاییدشده
                        </Badge>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--ink-muted)] tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" strokeWidth={1.75} />
                        {!hasTodayMeetings && (
                          <span>{formatJalali(m.startsAt, "short")} · </span>
                        )}
                        <span>{formatTimeFa(m.startsAt)}</span>
                        <span>({toPersianDigits(m.durationMinutes)} دقیقه)</span>
                      </span>
                      {m.location && (
                        <span className="inline-flex items-center gap-1 truncate max-w-[180px]">
                          <MapPin className="h-3 w-3 shrink-0" strokeWidth={1.75} />
                          <span className="truncate">{m.location}</span>
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Sub-section 2: Today's Tasks */}
          <div className="space-y-3 border-t border-[var(--border-hairline)] pt-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-[var(--ink-muted)]">
                تسک‌های پیش رو
              </h3>
              <Link
                href="/tasks?mine=true"
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--ink-muted)] hover:text-[var(--accent)] transition-colors"
              >
                <span>کارتابل من</span>
                <ArrowUpLeft className="h-3 w-3" strokeWidth={1.75} />
              </Link>
            </div>

            {data.upcomingTasks.length === 0 ? (
              <div className="py-5 text-center text-xs text-[var(--ink-subtle)]">
                تسکی در پیش ندارید.
              </div>
            ) : (
              <div className="divide-y divide-[var(--border-hairline)]">
                {data.upcomingTasks.map((t) => (
                  <div
                    key={t.id}
                    className="py-3 first:pt-0 last:pb-0 flex items-start gap-2.5"
                  >
                    {t.status === "in_progress" && (
                      <button
                        type="button"
                        onClick={() => completeTask(t.id)}
                        aria-label={`تکمیل ${t.title}`}
                        disabled={pendingId !== null}
                        aria-busy={pendingId === t.id}
                        title="تکمیل سریع"
                        className="mt-0.5 text-[var(--ink-muted)] hover:text-emerald-600 cursor-pointer shrink-0 transition-colors"
                      >
                        {pendingId === t.id ? (
                          <Clock className="h-4 w-4 animate-pulse" />
                        ) : (
                          <Circle className="h-4 w-4" strokeWidth={1.75} />
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => t.workId ? router.push("/bit-work#work-" + encodeURIComponent(t.workId)) : setFocusedTaskId(t.id)}
                      className="flex-1 min-w-0 text-right group cursor-pointer"
                    >
                      <div
                        className={`text-[13px] font-medium truncate transition-colors ${
                          t.status === "completed"
                            ? "line-through text-[var(--ink-subtle)]"
                            : "text-[var(--ink-primary)] group-hover:text-[var(--accent)]"
                        }`}
                      >
                        {t.title}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[var(--ink-muted)]">
                        <span
                          className="h-1.5 w-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: t.bitColor }}
                        />
                        <span>{t.bitName}</span>
                        <span>·</span>
                        <span
                          className={`tabular-nums ${
                            t.relativeDeadline.isOverdue
                              ? "text-rose-600 dark:text-rose-400 font-semibold"
                              : t.relativeDeadline.label === "امروز"
                                ? "text-amber-700 dark:text-amber-400 font-medium"
                                : ""
                          }`}
                        >
                          {t.relativeDeadline.label}
                        </span>
                        {t.status !== "in_progress" && (
                          <Badge className={TASK_STATUS_META[t.status].pillClass}>
                            {TASK_STATUS_META[t.status].shortLabel}
                          </Badge>
                        )}
                      </div>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

        </section>

        {/* Column 2: My Involved Events */}
        <section
          className={`${col2Span} rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4`}
        >
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-3">
            <h2 className="text-sm font-bold text-[var(--ink-primary)]">
              وضعیت رویدادهای من
            </h2>
            <span className="text-[11px] text-[var(--ink-muted)] tabular-nums">
              {toPersianDigits(data.myEvents.length)} رویداد
            </span>
          </div>

          {data.myEvents.length === 0 ? (
            <div className="py-10 text-center text-xs text-[var(--ink-subtle)]">
              در حال حاضر رویدادی مرتبط با شما یا بیت‌هایتان ثبت نشده است.
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)]">
              {data.myEvents.map((ev) => {

                return (
                  <div
                    key={ev.id}
                    className="py-4 first:pt-1 last:pb-1 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-2 w-2 rounded-full shrink-0"
                            style={{ backgroundColor: ev.color }}
                          />
                          <Link
                            href={`/events/${ev.id}`}
                            className="text-sm font-semibold text-[var(--ink-primary)] hover:text-[var(--accent)] transition-colors truncate"
                          >
                            {ev.name}
                          </Link>
                        </div>

                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <Badge className={`${progressBadge} tabular-nums`}>
                          {toPersianDigits(ev.progress)}٪
                        </Badge>
                        {ev.canAnalyze && <Link
                          href={`/events/${ev.id}`}
                          className="inline-flex h-6 items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 text-[11px] font-medium text-[var(--ink-muted)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] transition-colors"
                        >
                          <GitBranch className="h-3 w-3" strokeWidth={1.75} />
                          <span>مسیر بحرانی</span>
                        </Link>}
                      </div>
                    </div>

                    {/* Progress bar */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] text-[var(--ink-muted)] tabular-nums">
                        <span>
                          {toPersianDigits(ev.completedTasks)} از{" "}
                          {toPersianDigits(ev.totalTasks)} تسک
                        </span>
                        {ev.personal && <span>در محدودهٔ دسترسی شما</span>}
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[var(--bg-recessed)] overflow-hidden">
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${ev.progress}%` }}
                          transition={{ duration: 0.3, ease: "easeOut" }}
                          className={`h-full rounded-full ${progressBar}`}
                        />
                      </div>
                    </div>

                    {/* Participating Bits */}
                    {ev.participatingBits.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {ev.participatingBits.map((b) => (
                          <span
                            key={b.id}
                            className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-recessed)] px-2 py-0.5 text-[11px] text-[var(--ink-muted)]"
                          >
                            <span
                              className="h-1.5 w-1.5 rounded-full"
                              style={{ backgroundColor: b.color }}
                            />
                            <span>{b.label}</span>
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Next Critical Task Hint */}
                    {ev.nextCriticalTask && (
                      <button
                        type="button"
                        onClick={() =>
                          setFocusedTaskId(ev.nextCriticalTask!.id)
                        }
                        className="flex w-full items-center justify-between gap-2 rounded-lg bg-[var(--bg-recessed)] px-3 py-2 text-right text-xs hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                      >
                        <span className="truncate text-[var(--ink-primary)]">
                          <span className="font-medium text-[var(--ink-muted)]">
                            گام بعدی:{" "}
                          </span>
                          {ev.nextCriticalTask.title}
                        </span>
                        <span className="shrink-0 text-[11px] text-[var(--ink-muted)]">
                          {ev.nextCriticalTask.bitName}
                        </span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {hasBits && (
          <section className="lg:col-span-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
              <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                پیشرفت بیت‌ها
              </h2>
              <span className="text-[11px] text-[var(--ink-muted)] tabular-nums">
                {toPersianDigits(data.managedBits.length)} بیت
              </span>
            </div>

            <div className="divide-y divide-[var(--border-hairline)]">
              {data.managedBits.map((b) => {

                return (
                  <Link
                    key={b.id}
                    href={`/bits/${b.slug}`}
                    className="block py-3 first:pt-1 last:pb-1 group"
                  >
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="flex items-center gap-2 text-xs font-semibold text-[var(--ink-primary)] group-hover:text-[var(--accent)] transition-colors truncate">
                        <span
                          className="h-2 w-2 rounded-full shrink-0"
                          style={{ backgroundColor: b.color }}
                        />
                        <span className="truncate">{b.name}</span>
                      </span>
                      <Badge className={`${progressBadge} text-[10px] tabular-nums shrink-0`}>
                        {toPersianDigits(b.progress)}٪
                      </Badge>
                    </div>

                    <div className="h-1.5 w-full rounded-full bg-[var(--bg-recessed)] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${progressBar}`}
                        style={{ width: `${b.progress}%` }}
                      />
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[var(--ink-muted)] tabular-nums">
                      <span>{toPersianDigits(b.open)} باز</span>
                      {b.overdue > 0 && (
                        <span className="text-rose-600 dark:text-rose-400 font-medium">
                          {toPersianDigits(b.overdue)} عقب‌افتاده
                        </span>
                      )}
                      {b.blocked > 0 && (
                        <span className="text-amber-700 dark:text-amber-400 font-medium">
                          {toPersianDigits(b.blocked)} متوقف
                        </span>
                      )}
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        )}

      </div>

      </>}
      {review && <HomeRequest key={reviewId} task={review} onClose={() => setReviewId(null)} refresh={loadHome} />}
      <TaskDetailDrawer
        key={scope + focusedTaskId}
        taskId={focusedTask?.id ?? null}
        homeTask={focusedTask}
        onHomeComplete={focusedTask?.isAssignedToMe && focusedTask.status === "in_progress" && !pendingId
          ? () => completeTask(focusedTask.id) : undefined}
        onClose={() => setFocusedTaskId(null)}
        onChanged={loadHome}
        onSelectTask={(id) => setFocusedTaskId(id)}
      />
    </div>
  );
}
