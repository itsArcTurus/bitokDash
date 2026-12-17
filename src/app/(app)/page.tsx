"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import {
  AlertTriangle,
  ArrowUpLeft,
  Check,
  CheckCircle2,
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
import { TaskDetailDrawer } from "@/components/tasks/task-detail-drawer";
import { ROLE_LABELS, TASK_STATUS_META, type TaskStatus } from "@/lib/constants";
import {
  formatJalali,
  formatRelativeJalali,
  toPersianDigits,
} from "@/lib/jalali";
import type { HydratedTask } from "@/lib/task-queries";

type RoleView =
  | "secretary"
  | "coordinator"
  | "bit_member"
  | "mentor"
  | "association_member";

type HealthStatus = "healthy" | "at_risk" | "critical";

interface HomeMeetingItem {
  id: string;
  title: string;
  description: string;
  location: string;
  startsAt: string;
  durationMinutes: number;
  audienceType: "association" | "bit" | "custom";
  bitId: string | null;
  bitName: string | null;
  bitColor: string | null;
  tagId: string | null;
  tagName: string | null;
  myStatus: "invited" | "accepted" | "declined" | null;
  isMyMeeting: boolean;
}

interface HomeEventSummary {
  id: string;
  name: string;
  color: string;
  description: string;
  targetDate: string | null;
  healthScore: number;
  healthStatus: HealthStatus;
  healthLabel: "سالم" | "نیازمند توجه" | "بحرانی";
  healthReasons: string[];
  progress: number;
  totalTasks: number;
  completedTasks: number;
  criticalTotal: number;
  criticalCompleted: number;
  criticalBlocked: number;
  criticalOverdue: number;
  nextCriticalTask: {
    id: string;
    title: string;
    status: TaskStatus;
    bitName: string;
    isOverdue: boolean;
  } | null;
  participatingBits: Array<{ id: string; label: string; color: string }>;
}

interface BitHealthItem {
  id: string;
  name: string;
  slug: string;
  color: string;
  total: number;
  open: number;
  completed: number;
  overdue: number;
  blocked: number;
  progress: number;
  healthScore: number;
  healthStatus: HealthStatus;
  healthLabel: "سالم" | "نیازمند توجه" | "بحرانی";
}

interface HomeApiResponse {
  roleView: RoleView;
  todayTasks: Array<HydratedTask & { isAssignedToMe: boolean }>;
  attentionTasks?: Array<HydratedTask & { attentionReason: string }>;
  mentorPanel?: {
    subSectionNames: string[];
    totalActive: number;
    attentionTasks: Array<HydratedTask & { mentorReason: string }>;
    memberAwareness: Array<{
      userId: string;
      fullName: string;
      activeCount: number;
      overdueCount: number;
      blockedCount: number;
    }>;
  } | null;
  todayMeetings: HomeMeetingItem[];
  upcomingMeetings: HomeMeetingItem[];
  upcomingEvents: HomeEventSummary[];
  myEvents: HomeEventSummary[];
  rolePanel:
    | {
        kind: "secretary_bits";
        bits: BitHealthItem[];
      }
    | {
        kind: "coordinator_overview";
        myBits: BitHealthItem[];
        allEvents: HomeEventSummary[];
      }
    | null;
}

const ROLE_VIEW_LABELS: Record<RoleView, string> = {
  secretary: ROLE_LABELS.secretary,
  coordinator: ROLE_LABELS.coordinator,
  bit_member: ROLE_LABELS.member,
  mentor: ROLE_LABELS.mentor,
  association_member: ROLE_LABELS.association_member,
};

const HEALTH_META: Record<
  HealthStatus,
  { pillClass: string; barClass: string }
> = {
  healthy: {
    pillClass:
      "bg-[var(--bg-recessed)] text-emerald-700 border-[var(--border-hairline)] dark:text-emerald-400",
    barClass: "bg-emerald-600/80 dark:bg-emerald-500/80",
  },
  at_risk: {
    pillClass:
      "bg-[var(--bg-recessed)] text-amber-700 border-[var(--border-hairline)] dark:text-amber-400",
    barClass: "bg-amber-600/80 dark:bg-amber-500/80",
  },
  critical: {
    pillClass:
      "bg-rose-500/8 text-rose-700 border-rose-500/20 dark:bg-rose-500/12 dark:text-rose-300 dark:border-rose-500/25",
    barClass: "bg-rose-600/85 dark:bg-rose-500/85",
  },
};

function formatTimeFa(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return toPersianDigits(`${hh}:${mm}`);
}

export default function HomePage() {
  const { me, selectedTermId } = useApp();
  const { showToast } = useToast();

  const [data, setData] = useState<HomeApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [focusedTaskId, setFocusedTaskId] = useState<string | null>(null);
  const [rsvpPendingId, setRsvpPendingId] = useState<string | null>(null);

  const loadHome = useCallback(async () => {
    if (!selectedTermId) return;
    try {
      const res = await fetch(
        `/api/home?termId=${encodeURIComponent(selectedTermId)}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const json: HomeApiResponse = await res.json();
        setData(json);
      }
    } finally {
      setLoading(false);
    }
  }, [selectedTermId]);

  useEffect(() => {
    loadHome();
  }, [loadHome]);

  useEffect(() => {
    const onDataChanged = () => loadHome();
    window.addEventListener("bitok:data-changed", onDataChanged);
    return () => window.removeEventListener("bitok:data-changed", onDataChanged);
  }, [loadHome]);

  const toggleMyTaskComplete = async (
    task: HydratedTask & { isAssignedToMe: boolean }
  ) => {
    const next: TaskStatus =
      task.status === "completed" ? "in_progress" : "completed";
    setData((prev) =>
      prev
        ? {
            ...prev,
            todayTasks: prev.todayTasks.map((t) =>
              t.id === task.id ? { ...t, status: next } : t
            ),
          }
        : prev
    );
    const res = await fetch(`/api/tasks/${task.id}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: next }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      showToast(d.error || "تغییر وضعیت تسک ناموفق بود.", "error");
      await loadHome();
      return;
    }
    showToast(
      next === "completed" ? "تسک تکمیل شد." : "تسک به در حال انجام برگشت.",
      "success"
    );
    window.dispatchEvent(new Event("bitok:data-changed"));
    await loadHome();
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
      await loadHome();
    } finally {
      setRsvpPendingId(null);
    }
  };

  if (loading || !data) {
    return <DashboardSkeleton />;
  }

  const isSecretary = data.roleView === "secretary";
  const isCoordinator = data.roleView === "coordinator";
  const col1Span = isSecretary || isCoordinator ? "lg:col-span-4" : "lg:col-span-5";
  const col2Span = isSecretary
    ? "lg:col-span-5"
    : isCoordinator
      ? "lg:col-span-4"
      : "lg:col-span-7";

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
            {me?.activeTerm ? ` · ${me.activeTerm.name}` : ""}
          </p>
          {(isSecretary || isCoordinator) && (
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
      {data.attentionTasks && data.attentionTasks.length > 0 && (
        <section className="rounded-xl border border-amber-500/35 bg-amber-500/6 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-amber-500/20 text-amber-700 dark:text-amber-300">
                <AlertTriangle className="h-3.5 w-3.5" strokeWidth={2} />
              </span>
              <h2 className="text-xs font-bold text-[var(--ink-primary)]">
                نیازمند توجه ({toPersianDigits(data.attentionTasks.length)})
              </h2>
            </div>
            <Link
              href="/tasks?unassigned=true"
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent)] hover:underline"
            >
              <span>همه موارد</span>
              <ArrowUpLeft className="h-3 w-3" />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {data.attentionTasks.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setFocusedTaskId(t.id)}
                className="text-right rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 hover:border-amber-500/50 transition-colors cursor-pointer space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300">
                    نیازمند توجه · {t.attentionReason}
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
              </h3>
              {data.mentorPanel.attentionTasks.length === 0 ? (
                <p className="text-xs text-[var(--ink-subtle)] py-3">
                  همه کارهای تیم در جریان عادی است.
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
                        {t.mentorReason}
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
              {toPersianDigits(data.todayTasks.length)} تسک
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
                تسک‌های امروز
              </h3>
              <Link
                href="/tasks?mine=true"
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--ink-muted)] hover:text-[var(--accent)] transition-colors"
              >
                <span>کارتابل من</span>
                <ArrowUpLeft className="h-3 w-3" strokeWidth={1.75} />
              </Link>
            </div>

            {data.todayTasks.length === 0 ? (
              <div className="py-5 text-center text-xs text-[var(--ink-subtle)]">
                همه کارهای فوری امروز انجام شده‌اند.
              </div>
            ) : (
              <div className="divide-y divide-[var(--border-hairline)]">
                {data.todayTasks.map((t) => (
                  <div
                    key={t.id}
                    className="py-3 first:pt-0 last:pb-0 flex items-start gap-2.5"
                  >
                    {t.isAssignedToMe && (
                      <button
                        type="button"
                        onClick={() => toggleMyTaskComplete(t)}
                        title="تکمیل سریع"
                        className="mt-0.5 text-[var(--ink-muted)] hover:text-emerald-600 cursor-pointer shrink-0 transition-colors"
                      >
                        {t.status === "completed" ? (
                          <CheckCircle2
                            className="h-4 w-4 text-emerald-600 dark:text-emerald-400"
                            strokeWidth={1.75}
                          />
                        ) : (
                          <Circle className="h-4 w-4" strokeWidth={1.75} />
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setFocusedTaskId(t.id)}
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

          {/* Sub-section 3: Upcoming Events */}
          {data.upcomingEvents.length > 0 && (
            <div className="space-y-3 border-t border-[var(--border-hairline)] pt-4">
              <h3 className="text-xs font-semibold text-[var(--ink-muted)]">
                رویدادهای نزدیک
              </h3>
              <div className="flex flex-wrap gap-2">
                {data.upcomingEvents.map((ev) => (
                  <Link
                    key={ev.id}
                    href={`/events/${ev.id}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11px] hover:border-[var(--border-strong)] transition-colors"
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: ev.color }}
                    />
                    <span className="font-medium text-[var(--ink-primary)]">
                      {ev.name}
                    </span>
                    {ev.targetDate && (
                      <span className="text-[10px] text-[var(--ink-muted)] tabular-nums">
                        ({formatRelativeJalali(ev.targetDate).label})
                      </span>
                    )}
                  </Link>
                ))}
              </div>
            </div>
          )}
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
                const health = HEALTH_META[ev.healthStatus];
                const relTarget = ev.targetDate
                  ? formatRelativeJalali(ev.targetDate)
                  : null;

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
                        {relTarget && (
                          <div className="text-[11px] text-[var(--ink-muted)] tabular-nums pr-4">
                            زمان هدف: {formatJalali(ev.targetDate, "short")} (
                            {relTarget.label})
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <Badge className={`${health.pillClass} tabular-nums`}>
                          <span>{ev.healthLabel}</span>
                          <span>·</span>
                          <span>{toPersianDigits(ev.healthScore)}٪</span>
                        </Badge>
                        <Link
                          href={`/events/${ev.id}`}
                          className="inline-flex h-6 items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 text-[11px] font-medium text-[var(--ink-muted)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] transition-colors"
                        >
                          <GitBranch className="h-3 w-3" strokeWidth={1.75} />
                          <span>مسیر بحرانی</span>
                        </Link>
                      </div>
                    </div>

                    {/* Progress bar */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] text-[var(--ink-muted)] tabular-nums">
                        <span>
                          {toPersianDigits(ev.completedTasks)} از{" "}
                          {toPersianDigits(ev.totalTasks)} تسک
                        </span>
                        <span className="font-semibold text-[var(--ink-primary)]">
                          {toPersianDigits(ev.progress)}٪
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[var(--bg-recessed)] overflow-hidden">
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${ev.progress}%` }}
                          transition={{ duration: 0.3, ease: "easeOut" }}
                          className={`h-full rounded-full ${health.barClass}`}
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

        {/* Column 3: Strictly Role-Dependent Panel (Secretary or Coordinator ONLY) */}
        {data.rolePanel?.kind === "secretary_bits" && (
          <section className="lg:col-span-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
              <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                وضعیت سلامت هر بیت
              </h2>
              <span className="text-[11px] text-[var(--ink-muted)] tabular-nums">
                {toPersianDigits(data.rolePanel.bits.length)} بیت
              </span>
            </div>

            <div className="divide-y divide-[var(--border-hairline)]">
              {data.rolePanel.bits.map((b) => {
                const health = HEALTH_META[b.healthStatus];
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
                      <Badge className={`${health.pillClass} text-[10px] tabular-nums shrink-0`}>
                        {b.healthLabel} · {toPersianDigits(b.healthScore)}٪
                      </Badge>
                    </div>

                    <div className="h-1.5 w-full rounded-full bg-[var(--bg-recessed)] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${health.barClass}`}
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

        {data.rolePanel?.kind === "coordinator_overview" && (
          <section className="lg:col-span-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-5">
            <div className="border-b border-[var(--border-hairline)] pb-3">
              <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                سلامت بیت من و کل رویدادها
              </h2>
            </div>

            {/* Top block: Coordinator's own managed bits */}
            <div className="space-y-2">
              <h3 className="text-xs font-semibold text-[var(--ink-muted)]">
                بیت تحت هماهنگی من
              </h3>
              <div className="divide-y divide-[var(--border-hairline)]">
                {data.rolePanel.myBits.map((b) => {
                  const health = HEALTH_META[b.healthStatus];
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
                        <Badge className={`${health.pillClass} text-[10px] tabular-nums shrink-0`}>
                          {b.healthLabel} · {toPersianDigits(b.healthScore)}٪
                        </Badge>
                      </div>

                      <div className="h-1.5 w-full rounded-full bg-[var(--bg-recessed)] overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${health.barClass}`}
                          style={{ width: `${b.progress}%` }}
                        />
                      </div>

                      <div className="mt-2 flex flex-wrap items-center gap-x-3 text-[11px] text-[var(--ink-muted)] tabular-nums">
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
            </div>

            {/* Bottom block: All association events */}
            <div className="space-y-2 border-t border-[var(--border-hairline)] pt-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-[var(--ink-muted)]">
                  سلامت کل رویدادهای انجمن
                </h3>
                <span className="text-[11px] text-[var(--ink-subtle)] tabular-nums">
                  {toPersianDigits(data.rolePanel.allEvents.length)} رویداد
                </span>
              </div>

              {data.rolePanel.allEvents.length === 0 ? (
                <div className="py-4 text-center text-xs text-[var(--ink-subtle)]">
                  رویدادی ثبت نشده است.
                </div>
              ) : (
                <div className="divide-y divide-[var(--border-hairline)]">
                  {data.rolePanel.allEvents.map((ev) => {
                    const health = HEALTH_META[ev.healthStatus];
                    return (
                      <Link
                        key={ev.id}
                        href={`/events/${ev.id}`}
                        className="flex items-center justify-between gap-2 py-2 first:pt-1 last:pb-0 group"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="h-2 w-2 rounded-full shrink-0"
                            style={{ backgroundColor: ev.color }}
                          />
                          <span className="text-xs font-medium text-[var(--ink-primary)] group-hover:text-[var(--accent)] transition-colors truncate">
                            {ev.name}
                          </span>
                        </div>
                        <Badge className={`${health.pillClass} text-[10px] tabular-nums shrink-0`}>
                          {ev.healthLabel} · {toPersianDigits(ev.healthScore)}٪
                        </Badge>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        )}
      </div>

      <TaskDetailDrawer
        taskId={focusedTaskId}
        allTasks={data.todayTasks}
        onClose={() => setFocusedTaskId(null)}
        onChanged={loadHome}
        onSelectTask={(id) => setFocusedTaskId(id)}
      />
    </div>
  );
}
