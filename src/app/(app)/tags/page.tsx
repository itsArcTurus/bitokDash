"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  Calendar,
  GitBranch,
  ListChecks,
  Plus,
  Tag,
  Trash2,
} from "lucide-react";
import { useApp } from "@/components/providers/app-context";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { JalaliDatePicker } from "@/components/ui/jalali-date-picker";
import { Modal } from "@/components/ui/modal";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import {
  formatJalali,
  formatRelativeJalali,
  toPersianDigits,
} from "@/lib/jalali";

interface TagItem {
  id: string;
  name: string;
  bitId: string | null;
  bitName: string | null;
  description: string;
  color: string;
  targetDate?: string | null;
  participatingBits?: Array<{ id: string; name: string; color: string }>;
  stats: { total: number; completed: number; progress: number };
}

interface EventHealthItem {
  tagId: string;
  targetDate: string | null;
  healthScore: number;
  healthStatus: "healthy" | "at_risk" | "critical";
  healthLabel: "سالم" | "نیازمند توجه" | "بحرانی";
  criticalPathLength: number;
}

const HEALTH_BADGE_CLASSES: Record<
  EventHealthItem["healthStatus"],
  string
> = {
  healthy:
    "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70",
  at_risk:
    "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70",
  critical:
    "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/70",
};

export default function TagsPage() {
  const { me, selectedTermId } = useApp();
  const { showToast } = useToast();
  const [tags, setTags] = useState<TagItem[]>([]);
  const [healthByTagId, setHealthByTagId] = useState<
    Record<string, EventHealthItem>
  >({});
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);

  const [name, setName] = useState("");
  const [bitId, setBitId] = useState<string>("");
  const [description, setDescription] = useState("");
  const [color, setColor] = useState("#0D9488");
  const [targetDate, setTargetDate] = useState<string | null>(null);

  const loadTags = useCallback(async () => {
    if (!selectedTermId) return;
    const encoded = encodeURIComponent(selectedTermId);
    try {
      const [tagsRes, dashRes] = await Promise.all([
        fetch(`/api/tags?termId=${encoded}`, { cache: "no-store" }),
        fetch(`/api/dashboard?termId=${encoded}`, { cache: "no-store" }),
      ]);
      if (tagsRes.ok) {
        const d = await tagsRes.json();
        setTags(d.tags ?? []);
      }
      if (dashRes.ok) {
        const dd = await dashRes.json();
        const map: Record<string, EventHealthItem> = {};
        for (const ev of (dd.events ?? []) as EventHealthItem[]) {
          map[ev.tagId] = ev;
        }
        setHealthByTagId(map);
      }
    } finally {
      setLoading(false);
    }
  }, [selectedTermId]);

  useEffect(() => {
    loadTags();
  }, [loadTags]);

  useEffect(() => {
    const onDataChanged = () => loadTags();
    window.addEventListener("bitok:data-changed", onDataChanged);
    return () => window.removeEventListener("bitok:data-changed", onDataChanged);
  }, [loadTags]);

  const canCreate =
    Boolean(me?.permissions.isSecretary) ||
    (me?.permissions.coordinatedBitIds.length ?? 0) > 0;

  const openCreateModal = () => {
    if (!me?.permissions.isSecretary && !bitId) {
      setBitId(me?.permissions.coordinatedBitIds[0] ?? "");
    }
    setOpen(true);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/tags", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: name.trim(),
        bitId: bitId || null,
        description: description.trim(),
        color,
        targetDate,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      showToast(d.error || "خطا در ساخت تگ.", "error");
      return;
    }
    showToast("تگ رویداد ساخته شد.", "success");
    setName("");
    setDescription("");
    setTargetDate(null);
    setOpen(false);
    loadTags();
  };

  const handleDelete = async (id: string) => {
    const res = await fetch(`/api/tags/${id}`, { method: "DELETE" });
    if (res.ok) {
      showToast("تگ حذف شد.", "info");
      loadTags();
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[var(--ink-primary)]">
            رویدادها و تگ‌های موضوعی
          </h1>
          <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
            دسته‌بندی تسک‌های مرتبط با یک رویداد خاص (در سطح یک بیت یا مشترک بین چند بیت)
          </p>
        </div>
        {canCreate && (
          <Button onClick={openCreateModal}>
            <Plus className="h-4 w-4" strokeWidth={1.75} />
            <span>ساخت تگ رویداد</span>
          </Button>
        )}
      </div>

      {loading ? (
        <Skeleton className="h-64 rounded-2xl" />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {tags.map((tg) => {
            const health = healthByTagId[tg.id];
            const effectiveTargetDate = tg.targetDate ?? health?.targetDate ?? null;
            return (
              <div
                key={tg.id}
                className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Tag
                        className="h-4 w-4 shrink-0"
                        style={{ color: tg.color }}
                        strokeWidth={1.75}
                      />
                      <Link
                        href={`/events/${tg.id}`}
                        className="text-sm font-bold text-[var(--ink-primary)] hover:text-[var(--accent)] truncate"
                      >
                        {tg.name}
                      </Link>
                    </div>
                    {(me?.permissions.isSecretary ||
                      (tg.bitId &&
                        me?.permissions.coordinatedBitIds.includes(tg.bitId))) && (
                      <button
                        type="button"
                        onClick={() => handleDelete(tg.id)}
                        className="text-[var(--ink-subtle)] hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                      </button>
                    )}
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    {health && (
                      <Badge
                        className={`${HEALTH_BADGE_CLASSES[health.healthStatus]} tabular-nums`}
                      >
                        <Activity className="h-3 w-3" strokeWidth={2} />
                        <span>
                          سلامت: {toPersianDigits(health.healthScore)}٪ ·{" "}
                          {health.healthLabel}
                        </span>
                      </Badge>
                    )}
                    <Badge className="bg-[var(--bg-recessed)] border-[var(--border-hairline)] text-[var(--ink-muted)]">
                      {tg.bitName ? `اختصاصی ${tg.bitName}` : "مشترک کل انجمن"}
                    </Badge>
                    {tg.participatingBits?.map((pb) => (
                      <span
                        key={pb.id}
                        className="inline-flex items-center gap-1 rounded-full border border-[var(--border-hairline)] px-2 py-0.5 text-[10px]"
                      >
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: pb.color }}
                        />
                        {pb.name}
                      </span>
                    ))}
                  </div>

                  {effectiveTargetDate && (
                    <div className="mt-2 inline-flex items-center gap-1.5 text-[11px] text-[var(--ink-muted)] tabular-nums">
                      <Calendar className="h-3.5 w-3.5 text-[var(--ink-subtle)]" strokeWidth={1.75} />
                      <span>
                        تاریخ هدف: {formatJalali(effectiveTargetDate, "short")} ·{" "}
                        {formatRelativeJalali(effectiveTargetDate).label}
                      </span>
                    </div>
                  )}

                  {tg.description && (
                    <p className="mt-2.5 text-xs text-[var(--ink-muted)] leading-5">
                      {tg.description}
                    </p>
                  )}
                </div>

                <div className="space-y-3">
                  <div>
                    <div className="flex items-center justify-between text-xs mb-1.5 tabular-nums">
                      <span className="text-[var(--ink-muted)]">
                        {toPersianDigits(tg.stats.completed)} از{" "}
                        {toPersianDigits(tg.stats.total)} تسک
                      </span>
                      <span className="font-bold">
                        {toPersianDigits(tg.stats.progress)}٪
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-[var(--bg-recessed)] overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${tg.stats.progress}%`,
                          backgroundColor: tg.color,
                        }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-2 border-t border-[var(--border-hairline)] pt-3">
                    <Link
                      href={`/events/${tg.id}`}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 h-8 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-[var(--accent)] hover:text-white text-xs font-semibold transition-colors px-2.5"
                    >
                      <GitBranch className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>مسیر بحرانی و سلامت</span>
                    </Link>
                    <Link
                      href={`/tasks?tagId=${tg.id}`}
                      className="inline-flex items-center justify-center gap-1.5 h-8 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-hover)] text-xs font-medium transition-colors px-2.5"
                    >
                      <ListChecks className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>تسک‌ها</span>
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="ساخت تگ رویداد جدید">
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">نام رویداد یا تگ</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="مثلاً: رویداد معارفه پاییز"
              className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">محدوده تگ</label>
            <select
              value={bitId}
              onChange={(e) => setBitId(e.target.value)}
              className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs"
            >
              {me?.permissions.isSecretary && (
                <option value="">مشترک در سطح کل انجمن (همه بیت‌ها)</option>
              )}
              {me?.bits
                .filter(
                  (b) =>
                    me.permissions.isSecretary ||
                    me.permissions.coordinatedBitIds.includes(b.id)
                )
                .map((b) => (
                  <option key={b.id} value={b.id}>
                    اختصاصی بیت {b.name}
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">تاریخ هدف رویداد (اختیاری)</label>
            <JalaliDatePicker
              value={targetDate}
              onChange={setTargetDate}
              placeholder="انتخاب تاریخ هدف رویداد"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">توضیح</label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">رنگ</label>
            <div className="flex gap-2">
              {["#0D9488", "#254EDB", "#DB2777", "#7C3AED", "#D97706"].map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  className={`h-7 w-7 rounded-full cursor-pointer border-2 ${
                    color === c ? "border-[var(--ink-primary)]" : "border-transparent"
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              انصراف
            </Button>
            <Button type="submit">ایجاد تگ</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
