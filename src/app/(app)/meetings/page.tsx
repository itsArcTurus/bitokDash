"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Calendar,
  CalendarClock,
  Check,
  Clock,
  ExternalLink,
  List,
  MapPin,
  Plus,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { useApp } from "@/components/providers/app-context";
import { useToast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import {
  JalaliCalendar,
  type CalendarMeetingItem,
} from "@/components/tasks/jalali-calendar";
import { TaskDetailDrawer } from "@/components/tasks/task-detail-drawer";
import { MeetingModal } from "@/components/meetings/meeting-modal";
import { formatJalali, formatRelativeJalali, toPersianDigits } from "@/lib/jalali";
import type { HydratedTask } from "@/lib/task-queries";
import { normalizeLegacyTask } from "@/lib/legacy-demo-data";

export interface MeetingAttendee {
  userId: string;
  fullName: string;
  avatarColor: string;
  status: "invited" | "accepted" | "declined";
}

export interface MeetingItem extends CalendarMeetingItem {
  description: string;
  bitId: string | null;
  tagId: string | null;
  tagName: string | null;
  createdById: string;
  creatorName: string;
  attendees: MeetingAttendee[];
  myStatus: "invited" | "accepted" | "declined" | null;
  isMyMeeting: boolean;
  canManage: boolean;
}

type MeetingsViewMode = "calendar" | "list";

const RSVP_META: Record<
  "invited" | "accepted" | "declined",
  { label: string; pillClass: string }
> = {
  accepted: {
    label: "شرکت می‌کند",
    pillClass:
      "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70",
  },
  declined: {
    label: "غایب",
    pillClass:
      "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/70",
  },
  invited: {
    label: "در انتظار پاسخ",
    pillClass:
      "bg-stone-100 text-stone-600 border-stone-200 dark:bg-stone-800/70 dark:text-stone-300 dark:border-stone-700",
  },
};

const AUDIENCE_LABELS: Record<string, string> = {
  association: "کل اعضای انجمن",
  core_circle: "حلقه اصلی",
  bit: "اعضای بیت",
  custom: "مدعوین منتخب",
};

function formatTimeFa(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return toPersianDigits(`${hh}:${mm}`);
}

function MeetingsPageInner() {
  const searchParams = useSearchParams();
  const { me, selectedTermId } = useApp();
  const canCreateMeeting=me?.permissions.canCreateAnyMeeting && (!me.terms.length || selectedTermId===me.activeTerm?.id);
  const { showToast } = useToast();

  const [meetings, setMeetings] = useState<MeetingItem[]>([]);
  const [tasks, setTasks] = useState<HydratedTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<MeetingsViewMode>("calendar");

  const [createOpen, setCreateOpen] = useState(false);
  const [selectedMeeting, setSelectedMeeting] = useState<MeetingItem | null>(
    null
  );
  const [focusedTaskId, setFocusedTaskId] = useState<string | null>(null);
  const [rsvpPendingId, setRsvpPendingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Open modal automatically when ?new=1 and user has permission
  useEffect(() => {
    if (searchParams.get("new") === "1" && canCreateMeeting) {
      setCreateOpen(true);
    }
  }, [searchParams, canCreateMeeting]);

  const loadData = useCallback(async () => {
    if (!selectedTermId) return;
    try {
      const [meetingsRes, tasksRes] = await Promise.all([
        fetch(`/api/meetings?termId=${encodeURIComponent(selectedTermId)}`, {
          cache: "no-store",
        }),
        fetch(`/api/tasks?termId=${encodeURIComponent(selectedTermId)}`, {
          cache: "no-store",
        }),
      ]);

      if (meetingsRes.ok) {
        const md = await meetingsRes.json();
        const nextMeetings: MeetingItem[] = (md.meetings ?? []).map(
          (m: Record<string, unknown>) => ({
            id: String(m.id ?? ""),
            title: String(m.title ?? ""),
            description: String(m.description ?? ""),
            location: String(m.location ?? ""),
            startsAt: String(m.startsAt ?? new Date().toISOString()),
            durationMinutes: Number(m.durationMinutes ?? 60),
            audienceType:
              m.audienceType === "circle" ? "bit" : (m.audienceType as "association" | "bit" | "custom") ?? "association",
            bitId: (m.circleId as string | null) ?? null,
            bitName: (m.circleTitle as string | null) ?? null,
            bitColor: "#254EDB",
            tagId: null,
            tagName: null,
            createdById: String(m.createdById ?? ""),
            creatorName: String(m.creatorName ?? ""),
            canManage: Boolean(m.canManage),
            myStatus: (m.myStatus as "invited" | "accepted" | "declined" | null) ?? "accepted",
            isMyMeeting: Boolean(m.isMyMeeting ?? true),
            attendees: Array.isArray(m.attendees) ? m.attendees : [],
          })
        );
        setMeetings(nextMeetings);
        setSelectedMeeting((prev) =>
          prev ? nextMeetings.find((m) => m.id === prev.id) ?? null : null
        );
      }
      if (tasksRes.ok) {
        const td = await tasksRes.json();
        setTasks(
          (td.tasks ?? []).map((t: Record<string, unknown>) =>
            normalizeLegacyTask(
              {
                ...t,
                bitId: t.eventId ?? "",
                bitName: t.eventTitle ?? "رویداد",
                deadline: t.dueAt ?? null,
              },
              selectedTermId
            )
          )
        );
      }
    } finally {
      setLoading(false);
    }
  }, [selectedTermId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const onDataChanged = () => loadData();
    window.addEventListener("bitok:data-changed", onDataChanged);
    return () => window.removeEventListener("bitok:data-changed", onDataChanged);
  }, [loadData]);

  const { upcomingMeetings, pastMeetings } = useMemo(() => {
    const nowMs = Date.now();
    const upcoming: MeetingItem[] = [];
    const past: MeetingItem[] = [];

    for (const m of meetings) {
      const endMs =
        new Date(m.startsAt).getTime() + m.durationMinutes * 60 * 1000;
      if (endMs >= nowMs) {
        upcoming.push(m);
      } else {
        past.push(m);
      }
    }

    upcoming.sort(
      (a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime()
    );
    past.sort(
      (a, b) => new Date(b.startsAt).getTime() - new Date(a.startsAt).getTime()
    );

    return { upcomingMeetings: upcoming, pastMeetings: past };
  }, [meetings]);

  const handleRsvp = async (
    meetingId: string,
    rsvpStatus: "accepted" | "declined"
  ) => {
    setRsvpPendingId(meetingId);
    try {
      const res = await fetch(`/api/meetings/${meetingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rsvpStatus }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error || "ثبت وضعیت حضور ناموفق بود.", "error");
        return;
      }
      showToast(
        rsvpStatus === "accepted"
          ? "حضور شما در جلسه ثبت شد."
          : "عدم حضور شما ثبت شد.",
        "success"
      );
      window.dispatchEvent(new Event("bitok:data-changed"));
      await loadData();
    } finally {
      setRsvpPendingId(null);
    }
  };

  const handleDelete = async (meetingId: string) => {
    setDeletingId(meetingId);
    try {
      const res = await fetch(`/api/meetings/${meetingId}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error || "حذف جلسه ناموفق بود.", "error");
        return;
      }
      showToast("جلسه لغو و حذف شد.", "success");
      setConfirmDeleteId(null);
      setSelectedMeeting(null);
      window.dispatchEvent(new Event("bitok:data-changed"));
      await loadData();
    } finally {
      setDeletingId(null);
    }
  };

  const renderMeetingCard = (m: MeetingItem, isPast: boolean) => {
    const isLink = m.location.trim().startsWith("http");
    const acceptedCount = m.attendees.filter(
      (a) => a.status === "accepted"
    ).length;

    return (
      <div
        key={m.id}
        className={`rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 transition-colors ${
          isPast ? "opacity-80" : ""
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setConfirmDeleteId(null);
                  setSelectedMeeting(m);
                }}
                className="text-sm font-bold text-[var(--ink-primary)] hover:text-[var(--accent)] transition-colors text-right cursor-pointer"
              >
                {m.title}
              </button>
              <Badge className="bg-[var(--bg-recessed)] text-[var(--ink-muted)] border-[var(--border-hairline)]">
                {AUDIENCE_LABELS[m.audienceType] ?? "جلسه"}
              </Badge>
              {m.bitName && (
                <Badge className="bg-[var(--bg-canvas)] text-[var(--ink-primary)] border-[var(--border-hairline)]">
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: m.bitColor || "var(--accent)" }}
                  />
                  <span>{m.bitName}</span>
                </Badge>
              )}
              {m.tagName && (
                <Badge className="bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800/70">
                  {m.tagName}
                </Badge>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[var(--ink-muted)] tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>{formatJalali(m.startsAt, "long")}</span>
                <span className="text-[var(--ink-subtle)]">
                  ({formatRelativeJalali(m.startsAt).label})
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>
                  ساعت {formatTimeFa(m.startsAt)} ·{" "}
                  {toPersianDigits(m.durationMinutes)} دقیقه
                </span>
              </span>
              {m.location && (
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <MapPin className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                  {isLink ? (
                    <a
                      href={m.location}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[var(--accent)] hover:underline truncate max-w-[220px]"
                      dir="ltr"
                    >
                      <span className="truncate">{m.location}</span>
                      <ExternalLink className="h-3 w-3 shrink-0" strokeWidth={1.75} />
                    </a>
                  ) : (
                    <span className="truncate">{m.location}</span>
                  )}
                </span>
              )}
            </div>

            {m.description && (
              <p className="text-xs leading-5 text-[var(--ink-muted)] line-clamp-2">
                {m.description}
              </p>
            )}

            {/* Attendees avatars */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <div className="flex -space-x-1.5 space-x-reverse">
                {m.attendees.slice(0, 6).map((a) => (
                  <span
                    key={a.userId}
                    title={`${a.fullName} — ${RSVP_META[a.status].label}`}
                    className="inline-flex h-6 w-6 items-center justify-center rounded-full border-2 border-[var(--bg-surface)] text-[10px] font-bold text-white"
                    style={{ backgroundColor: a.avatarColor }}
                  >
                    {a.fullName.trim().charAt(0)}
                  </span>
                ))}
                {m.attendees.length > 6 && (
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border-2 border-[var(--bg-surface)] bg-[var(--bg-recessed)] text-[10px] font-semibold text-[var(--ink-muted)] tabular-nums">
                    +{toPersianDigits(m.attendees.length - 6)}
                  </span>
                )}
              </div>
              <span className="text-[11px] text-[var(--ink-muted)] tabular-nums">
                {toPersianDigits(acceptedCount)} از{" "}
                {toPersianDigits(m.attendees.length)} تایید حضور
              </span>
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!isPast && (
              <>
                <Button
                  size="sm"
                  variant={m.myStatus === "accepted" ? "primary" : "outline"}
                  loading={rsvpPendingId === m.id}
                  onClick={() => handleRsvp(m.id, "accepted")}
                >
                  <Check className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>شرکت می‌کنم</span>
                </Button>
                <Button
                  size="sm"
                  variant={m.myStatus === "declined" ? "danger" : "outline"}
                  loading={rsvpPendingId === m.id}
                  onClick={() => handleRsvp(m.id, "declined")}
                >
                  <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>نمی‌توانم</span>
                </Button>
              </>
            )}

            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setConfirmDeleteId(null);
                setSelectedMeeting(m);
              }}
            >
              جزئیات
            </Button>

            {m.canManage &&
              (confirmDeleteId === m.id ? (
                <div className="flex items-center gap-1">
                  <Button
                    size="sm"
                    variant="danger"
                    loading={deletingId === m.id}
                    onClick={() => handleDelete(m.id)}
                  >
                    تأیید حذف
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setConfirmDeleteId(null)}
                  >
                    انصراف
                  </Button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(m.id)}
                  title="لغو و حذف جلسه"
                  className="rounded-lg border border-[var(--border-hairline)] p-1.5 text-[var(--ink-muted)] hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50 transition-colors cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
              ))}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[var(--ink-primary)]">
            جلسات داخلی و تقویم انجمن
          </h1>
          <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
            تقویم یکپارچه جلسات و ددلاین تسک‌های انجمن در دوره فعال
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recessed)] p-1">
            <button
              type="button"
              onClick={() => setViewMode("calendar")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                viewMode === "calendar"
                  ? "bg-[var(--bg-surface)] text-[var(--ink-primary)] font-semibold border border-[var(--border-hairline)]"
                  : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <Calendar className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>نمای تقویم شمسی</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                viewMode === "list"
                  ? "bg-[var(--bg-surface)] text-[var(--ink-primary)] font-semibold border border-[var(--border-hairline)]"
                  : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <List className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>فهرست جلسات</span>
            </button>
          </div>

          {canCreateMeeting && (
            <Button size="md" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" strokeWidth={1.75} />
              <span>تنظیم جلسه جدید</span>
            </Button>
          )}
        </div>
      </div>

      {/* Main content */}
      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-96 rounded-2xl" />
        </div>
      ) : viewMode === "calendar" ? (
        <JalaliCalendar
          tasks={tasks}
          meetings={meetings}
          onSelectTask={(id) => setFocusedTaskId(id)}
          onSelectMeeting={(item) => {
            const full = meetings.find((m) => m.id === item.id);
            if (full) {
              setConfirmDeleteId(null);
              setSelectedMeeting(full);
            }
          }}
        />
      ) : meetings.length === 0 ? (
        <EmptyState
          icon={CalendarClock}
          title="هنوز جلسه‌ای در این دوره ثبت نشده است"
          description="جلسات عمومی انجمن، جلسات بیت‌ها و جلسات هماهنگی رویدادها در این بخش نمایش داده می‌شوند."
          action={
            canCreateMeeting ? (
              <Button size="sm" onClick={() => setCreateOpen(true)}>
                <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>تنظیم جلسه جدید</span>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-6">
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                جلسات پیش‌رو
              </h2>
              <span className="text-xs text-[var(--ink-muted)] tabular-nums">
                {toPersianDigits(upcomingMeetings.length)} جلسه
              </span>
            </div>
            {upcomingMeetings.length === 0 ? (
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-8 text-center text-xs text-[var(--ink-muted)]">
                جلسه پیش‌رویی در حال حاضر برنامه‌ریزی نشده است.
              </div>
            ) : (
              <div className="space-y-3">
                {upcomingMeetings.map((m) => renderMeetingCard(m, false))}
              </div>
            )}
          </section>

          {pastMeetings.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[var(--ink-muted)]">
                  جلسات گذشته
                </h2>
                <span className="text-xs text-[var(--ink-subtle)] tabular-nums">
                  {toPersianDigits(pastMeetings.length)} جلسه
                </span>
              </div>
              <div className="space-y-3">
                {pastMeetings.map((m) => renderMeetingCard(m, true))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Meeting Detail Modal */}
      <Modal
        open={Boolean(selectedMeeting)}
        onClose={() => {
          setSelectedMeeting(null);
          setConfirmDeleteId(null);
        }}
        title={selectedMeeting?.title ?? ""}
        subtitle={
          selectedMeeting
            ? `${formatJalali(selectedMeeting.startsAt, "long")} · ساعت ${formatTimeFa(selectedMeeting.startsAt)} (${toPersianDigits(selectedMeeting.durationMinutes)} دقیقه)`
            : undefined
        }
        maxWidthClass="max-w-lg"
      >
        {selectedMeeting && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge className="bg-[var(--bg-recessed)] text-[var(--ink-muted)] border-[var(--border-hairline)]">
                {AUDIENCE_LABELS[selectedMeeting.audienceType] ?? "جلسه"}
              </Badge>
              {selectedMeeting.bitName && (
                <Badge className="bg-[var(--bg-canvas)] text-[var(--ink-primary)] border-[var(--border-hairline)]">
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{
                      backgroundColor:
                        selectedMeeting.bitColor || "var(--accent)",
                    }}
                  />
                  <span>{selectedMeeting.bitName}</span>
                </Badge>
              )}
              {selectedMeeting.tagName && (
                <Badge className="bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800/70">
                  {selectedMeeting.tagName}
                </Badge>
              )}
              <span className="text-[11px] text-[var(--ink-subtle)] mr-auto">
                ایجادکننده: {selectedMeeting.creatorName}
              </span>
            </div>

            {/* Location */}
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recessed)]/50 px-3.5 py-2.5 text-xs">
              <div className="flex items-center gap-2 text-[var(--ink-primary)]">
                <MapPin
                  className="h-4 w-4 text-[var(--ink-muted)] shrink-0"
                  strokeWidth={1.75}
                />
                {selectedMeeting.location ? (
                  selectedMeeting.location.trim().startsWith("http") ? (
                    <a
                      href={selectedMeeting.location}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 font-medium text-[var(--accent)] hover:underline break-all"
                      dir="ltr"
                    >
                      <span>{selectedMeeting.location}</span>
                      <ExternalLink
                        className="h-3.5 w-3.5 shrink-0"
                        strokeWidth={1.75}
                      />
                    </a>
                  ) : (
                    <span>{selectedMeeting.location}</span>
                  )
                ) : (
                  <span className="text-[var(--ink-subtle)]">
                    مکان یا لینک جلسه مشخص نشده است
                  </span>
                )}
              </div>
            </div>

            {/* Description */}
            {selectedMeeting.description && (
              <div className="space-y-1">
                <div className="text-xs font-semibold text-[var(--ink-primary)]">
                  دستور جلسه و توضیحات
                </div>
                <p className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-xs leading-6 text-[var(--ink-muted)] whitespace-pre-line">
                  {selectedMeeting.description}
                </p>
              </div>
            )}

            {/* RSVP Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
              <span className="text-xs font-semibold text-[var(--ink-primary)]">
                وضعیت حضور شما
              </span>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant={
                    selectedMeeting.myStatus === "accepted"
                      ? "primary"
                      : "outline"
                  }
                  loading={rsvpPendingId === selectedMeeting.id}
                  onClick={() => handleRsvp(selectedMeeting.id, "accepted")}
                >
                  <Check className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>شرکت می‌کنم</span>
                </Button>
                <Button
                  size="sm"
                  variant={
                    selectedMeeting.myStatus === "declined"
                      ? "danger"
                      : "outline"
                  }
                  loading={rsvpPendingId === selectedMeeting.id}
                  onClick={() => handleRsvp(selectedMeeting.id, "declined")}
                >
                  <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>نمی‌توانم</span>
                </Button>
              </div>
            </div>

            {/* Attendees */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--ink-primary)]">
                  <Users
                    className="h-3.5 w-3.5 text-[var(--ink-muted)]"
                    strokeWidth={1.75}
                  />
                  <span>مدعوین جلسه</span>
                </span>
                <span className="text-[11px] text-[var(--ink-muted)] tabular-nums">
                  {toPersianDigits(selectedMeeting.attendees.length)} نفر
                </span>
              </div>

              <div className="max-h-48 overflow-y-auto rounded-xl border border-[var(--border-hairline)] divide-y divide-[var(--border-hairline)]">
                {selectedMeeting.attendees.length === 0 ? (
                  <div className="px-3 py-4 text-center text-xs text-[var(--ink-subtle)]">
                    مدعوی ثبت نشده است.
                  </div>
                ) : (
                  selectedMeeting.attendees.map((att) => (
                    <div
                      key={att.userId}
                      className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white"
                          style={{ backgroundColor: att.avatarColor }}
                        >
                          {att.fullName.trim().charAt(0)}
                        </span>
                        <span className="truncate font-medium text-[var(--ink-primary)]">
                          {att.fullName}
                        </span>
                      </div>
                      <Badge className={RSVP_META[att.status].pillClass}>
                        {RSVP_META[att.status].label}
                      </Badge>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Manager delete */}
            {selectedMeeting.canManage && (
              <div className="flex items-center justify-between border-t border-[var(--border-hairline)] pt-3">
                {confirmDeleteId === selectedMeeting.id ? (
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="text-xs text-rose-600 font-medium">
                      جلسه حذف و به مدعوین اعلان لغو ارسال شود؟
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="danger"
                        loading={deletingId === selectedMeeting.id}
                        onClick={() => handleDelete(selectedMeeting.id)}
                      >
                        بله، حذف شود
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setConfirmDeleteId(null)}
                      >
                        انصراف
                      </Button>
                    </div>
                  </div>
                ) : (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-rose-600 hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-950/40"
                    onClick={() => setConfirmDeleteId(selectedMeeting.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>لغو و حذف جلسه</span>
                  </Button>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>

      <TaskDetailDrawer
        taskId={focusedTaskId}
        v2Mode
        onClose={() => setFocusedTaskId(null)}
        onChanged={loadData}
        onSelectTask={(id) => setFocusedTaskId(id)}
      />

      <MeetingModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={loadData}
      />
    </div>
  );
}

export default function MeetingsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 rounded-2xl" />}>
      <MeetingsPageInner />
    </Suspense>
  );
}
