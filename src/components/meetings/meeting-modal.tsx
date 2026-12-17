"use client";

import React, { useEffect, useMemo, useState } from "react";
import { CalendarClock, Check, MapPin, Users } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { JalaliDatePicker } from "@/components/ui/jalali-date-picker";
import { useApp } from "@/components/providers/app-context";
import { useToast } from "@/components/ui/toast";
import { toPersianDigits } from "@/lib/jalali";

const DURATION_OPTIONS = [30, 45, 60, 90, 120] as const;

interface TagOption {
  id: string;
  name: string;
  color: string;
}

export function MeetingModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated?: () => void;
}) {
  const { me, selectedTermId } = useApp();
  const { showToast } = useToast();

  const isSecretary = Boolean(me?.permissions.isSecretary);
  const managedBits = useMemo(() => {
    if (!me) return [];
    if (isSecretary) return me.bits.filter((b) => !b.isArchived);
    const coordSet = new Set(me.permissions.coordinatedBitIds);
    return me.bits.filter((b) => !b.isArchived && coordSet.has(b.id));
  }, [me, isSecretary]);

  const [title, setTitle] = useState("");
  const [dateIso, setDateIso] = useState<string | null>(() =>
    new Date().toISOString()
  );
  const [startTime, setStartTime] = useState("16:00");
  const [durationMinutes, setDurationMinutes] = useState<number>(60);
  const [location, setLocation] = useState("");
  const [description, setDescription] = useState("");
  const [audienceType, setAudienceType] = useState<
    "association" | "core_circle" | "bit" | "custom"
  >("core_circle");
  const [bitId, setBitId] = useState<string>("");
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [tagId, setTagId] = useState<string>("");
  const [tags, setTags] = useState<TagOption[]>([]);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle("");
    setDateIso(new Date().toISOString());
    setStartTime("16:00");
    setDurationMinutes(60);
    setLocation("");
    setDescription("");
    setTagId("");
    setSelectedMemberIds([]);

    if (isSecretary) {
      setAudienceType("core_circle");
      setBitId(managedBits[0]?.id ?? "");
    } else if (managedBits.length > 0) {
      setAudienceType("core_circle");
      setBitId(managedBits[0].id);
    } else {
      setAudienceType("custom");
      setBitId("");
    }
  }, [open, isSecretary, managedBits]);

  useEffect(() => {
    if (!open || !selectedTermId) return;
    let active = true;
    fetch(`/api/tags?termId=${encodeURIComponent(selectedTermId)}`, {
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((d) => {
        if (!active || !d) return;
        setTags(d.tags ?? []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, selectedTermId]);

  const toggleMember = (memberId: string) => {
    setSelectedMemberIds((prev) =>
      prev.includes(memberId)
        ? prev.filter((id) => id !== memberId)
        : [...prev, memberId]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (cleanTitle.length < 2) {
      showToast("عنوان جلسه حداقل باید ۲ کاراکتر باشد.", "error");
      return;
    }
    if (!dateIso) {
      showToast("لطفاً تاریخ جلسه را انتخاب کنید.", "error");
      return;
    }
    if (audienceType === "bit" && !bitId) {
      showToast("لطفاً بیت مورد نظر را انتخاب کنید.", "error");
      return;
    }
    if (audienceType === "custom" && selectedMemberIds.length === 0) {
      showToast("لطفاً حداقل یک عضو را برای دعوت انتخاب کنید.", "error");
      return;
    }

    const baseDate = new Date(dateIso);
    if (Number.isNaN(baseDate.getTime())) {
      showToast("تاریخ انتخاب‌شده معتبر نیست.", "error");
      return;
    }
    const [hhStr, mmStr] = startTime.split(":");
    const hh = Number(hhStr);
    const mm = Number(mmStr);
    const combined = new Date(
      baseDate.getFullYear(),
      baseDate.getMonth(),
      baseDate.getDate(),
      Number.isFinite(hh) ? hh : 16,
      Number.isFinite(mm) ? mm : 0,
      0,
      0
    );

    setSubmitting(true);
    try {
      const res = await fetch("/api/meetings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          termId: selectedTermId,
          title: cleanTitle,
          description: description.trim(),
          location: location.trim(),
          startsAt: combined.toISOString(),
          durationMinutes,
          audienceType,
          bitId: audienceType === "bit" ? bitId : null,
          tagId: tagId || null,
          attendeeIds:
            audienceType === "custom" ? selectedMemberIds : undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error || "ثبت جلسه با خطا مواجه شد.", "error");
        return;
      }
      showToast("جلسه تنظیم شد و برای مدعوین اعلان ارسال شد.", "success");
      window.dispatchEvent(new Event("bitok:data-changed"));
      onCreated?.();
      onClose();
    } catch {
      showToast("خطای ارتباط با سرور هنگام ثبت جلسه.", "error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="تنظیم جلسه جدید"
      maxWidthClass="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Title */}
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-[var(--ink-primary)]">
            عنوان جلسه <span className="text-rose-500">*</span>
          </label>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="مثلاً: جلسه هماهنگی هفته پژوهش"
            className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-subtle)] focus:border-[var(--accent)] focus:outline-none"
          />
        </div>

        {/* Date & Time */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="min-w-0">
            <label className="mb-1.5 block text-xs font-semibold text-[var(--ink-primary)]">
              تاریخ جلسه
            </label>
            <JalaliDatePicker
              value={dateIso}
              onChange={setDateIso}
              placeholder="انتخاب تاریخ"
              fullWidth
            />
          </div>
          <div className="min-w-0">
            <label className="mb-1.5 block text-xs font-semibold text-[var(--ink-primary)]">
              ساعت شروع
            </label>
            <div className="relative">
              <CalendarClock
                className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-muted)]"
                strokeWidth={1.75}
              />
              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] pr-9 pl-3 text-xs text-[var(--ink-primary)] tabular-nums focus:border-[var(--accent)] focus:outline-none"
                dir="ltr"
              />
            </div>
          </div>
        </div>

        {/* Duration */}
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-[var(--ink-primary)]">
            مدت زمان جلسه
          </label>
          <div className="flex flex-wrap gap-1.5">
            {DURATION_OPTIONS.map((mins) => {
              const active = durationMinutes === mins;
              return (
                <button
                  key={mins}
                  type="button"
                  onClick={() => setDurationMinutes(mins)}
                  className={`h-8 rounded-lg border px-3 text-xs font-medium tabular-nums transition-colors cursor-pointer ${
                    active
                      ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold"
                      : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-muted)] hover:bg-[var(--bg-recessed)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {toPersianDigits(mins)} دقیقه
                </button>
              );
            })}
          </div>
        </div>

        {/* Location */}
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-[var(--ink-primary)]">
            مکان یا لینک جلسه
          </label>
          <div className="relative">
            <MapPin
              className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-muted)]"
              strokeWidth={1.75}
            />
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="اتاق شورا یا لینک گوگل میت"
              className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] pr-9 pl-3 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-subtle)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>
        </div>

        {/* Audience */}
        <div className="space-y-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recessed)]/50 p-3">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-primary)]">
            <Users className="h-3.5 w-3.5 text-[var(--ink-muted)]" strokeWidth={1.75} />
            <span>مخاطبان جلسه</span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(isSecretary || managedBits.length > 0) && (
              <button
                type="button"
                onClick={() => setAudienceType("core_circle")}
                className={`h-8 rounded-lg border px-3 text-xs font-medium transition-colors cursor-pointer ${
                  audienceType === "core_circle"
                    ? "border-[var(--accent)] bg-[var(--bg-surface)] text-[var(--accent)] font-semibold"
                    : "border-[var(--border-hairline)] bg-[var(--bg-surface)]/70 text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                }`}
              >
                اعضای حلقه اصلی
              </button>
            )}
            {isSecretary && (
              <button
                type="button"
                onClick={() => setAudienceType("association")}
                className={`h-8 rounded-lg border px-3 text-xs font-medium transition-colors cursor-pointer ${
                  audienceType === "association"
                    ? "border-[var(--accent)] bg-[var(--bg-surface)] text-[var(--accent)] font-semibold"
                    : "border-[var(--border-hairline)] bg-[var(--bg-surface)]/70 text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                }`}
              >
                کل اعضای انجمن
              </button>
            )}
            {managedBits.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setAudienceType("bit");
                  if (!bitId && managedBits[0]) setBitId(managedBits[0].id);
                }}
                className={`h-8 rounded-lg border px-3 text-xs font-medium transition-colors cursor-pointer ${
                  audienceType === "bit"
                    ? "border-[var(--accent)] bg-[var(--bg-surface)] text-[var(--accent)] font-semibold"
                    : "border-[var(--border-hairline)] bg-[var(--bg-surface)]/70 text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                }`}
              >
                اعضای یک بیت
              </button>
            )}
            <button
              type="button"
              onClick={() => setAudienceType("custom")}
              className={`h-8 rounded-lg border px-3 text-xs font-medium transition-colors cursor-pointer ${
                audienceType === "custom"
                  ? "border-[var(--accent)] bg-[var(--bg-surface)] text-[var(--accent)] font-semibold"
                  : "border-[var(--border-hairline)] bg-[var(--bg-surface)]/70 text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              }`}
            >
              انتخاب دستی اعضا
            </button>
          </div>

          {audienceType === "bit" && (
            <div>
              <select
                value={bitId}
                onChange={(e) => setBitId(e.target.value)}
                className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--ink-primary)] focus:border-[var(--accent)] focus:outline-none"
              >
                {managedBits.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {audienceType === "custom" && (
            <div className="max-h-40 overflow-y-auto rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] divide-y divide-[var(--border-hairline)]">
              {(me?.members ?? []).map((member) => {
                const checked = selectedMemberIds.includes(member.id);
                return (
                  <label
                    key={member.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-xs cursor-pointer hover:bg-[var(--bg-recessed)]/60"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white"
                        style={{ backgroundColor: member.avatarColor }}
                      >
                        {member.fullName.trim().charAt(0)}
                      </span>
                      <span className="truncate text-[var(--ink-primary)] font-medium">
                        {member.fullName}
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleMember(member.id)}
                      className="sr-only"
                    />
                    <span
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                        checked
                          ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                          : "border-[var(--border-strong)] bg-[var(--bg-canvas)]"
                      }`}
                    >
                      {checked && <Check className="h-3 w-3" strokeWidth={2.25} />}
                    </span>
                  </label>
                );
              })}
            </div>
          )}
        </div>

        {/* Related Event */}
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-[var(--ink-primary)]">
            رویداد مرتبط (اختیاری)
          </label>
          <select
            value={tagId}
            onChange={(e) => setTagId(e.target.value)}
            className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--ink-primary)] focus:border-[var(--accent)] focus:outline-none"
          >
            <option value="">بدون رویداد خاص</option>
            {tags.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>

        {/* Description / Agenda */}
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-[var(--ink-primary)]">
            دستور جلسه / توضیحات
          </label>
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="محورهای گفتگو، خروجی‌های مورد انتظار یا موارد آمادگی پیش از جلسه..."
            className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-xs leading-5 text-[var(--ink-primary)] placeholder:text-[var(--ink-subtle)] focus:border-[var(--accent)] focus:outline-none"
          />
        </div>

        {/* Actions */}
        <div className="flex items-center justify-end gap-2 border-t border-[var(--border-hairline)] pt-3">
          <Button type="button" variant="secondary" onClick={onClose}>
            انصراف
          </Button>
          <Button type="submit" loading={submitting}>
            ثبت جلسه و ارسال دعوت
          </Button>
        </div>
      </form>
    </Modal>
  );
}