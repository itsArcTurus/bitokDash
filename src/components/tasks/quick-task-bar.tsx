"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Plus, SlidersHorizontal } from "lucide-react";
import { useApp } from "@/components/providers/app-context";
import { useToast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import { JalaliDatePicker } from "@/components/ui/jalali-date-picker";
import type { TaskPriority } from "@/lib/constants";

export function QuickTaskBar({
  tags,
  onCreated,
}: {
  tags: Array<{ id: string; name: string }>;
  onCreated: () => Promise<void> | void;
}) {
  const { me, selectedTermId } = useApp();
  const { showToast } = useToast();

  const isSecretary = Boolean(me?.permissions.isSecretary);
  const coordinatedBitIds = me?.permissions.coordinatedBitIds;

  const manageableBits = useMemo(() => {
    const allBits = me?.bits ?? [];
    return allBits.filter(
      (b) => isSecretary || coordinatedBitIds?.includes(b.id)
    );
  }, [me?.bits, isSecretary, coordinatedBitIds]);

  const [title, setTitle] = useState("");
  const [bitId, setBitId] = useState("");
  const [assigneeId, setAssigneeId] = useState("");
  const [priority, setPriority] = useState<TaskPriority>("normal");
  const [deadline, setDeadline] = useState<string | null>(null);
  const [tagId, setTagId] = useState("");
  const [showOptions, setShowOptions] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!bitId && manageableBits.length > 0) {
      setBitId(manageableBits[0].id);
    }
  }, [bitId, manageableBits]);

  if (manageableBits.length === 0) return null;

  const activeTerm = me?.terms.find((t) => t.id === selectedTermId);
  if (activeTerm && !activeTerm.isActive) return null;

  const hasExtras = Boolean(assigneeId || priority !== "normal" || deadline || tagId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !bitId) return;
    setSaving(true);
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          bitId,
          termId: selectedTermId,
          assigneeId: assigneeId || null,
          priority,
          deadline,
          tagIds: tagId ? [tagId] : [],
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "ساخت تسک ناموفق بود.", "error");
        return;
      }
      setTitle("");
      setDeadline(null);
      const createdId = data.task?.id ?? data.id;
      showToast("تسک تکی ثبت شد.", "success", {
        label: "مشاهده تسک",
        href: createdId ? `/tasks?focus=${encodeURIComponent(createdId)}` : "/tasks",
      });
      await onCreated();
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5 space-y-2"
    >
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="+ تسک تکی سریع: عنوان را بنویسید و Enter بزنید..."
          className="h-9 flex-1 min-w-[200px] rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] px-3 text-xs font-medium text-[var(--ink-primary)] placeholder:text-[var(--ink-subtle)] outline-none focus:border-[var(--accent)]"
        />

        <select
          aria-label="بیت"
          value={bitId}
          onChange={(e) => setBitId(e.target.value)}
          className="h-9 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs outline-none"
        >
          {manageableBits.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() => setShowOptions((v) => !v)}
          className={`inline-flex items-center gap-1.5 h-9 rounded-lg border px-2.5 text-xs cursor-pointer transition-colors ${
            showOptions || hasExtras
              ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-medium"
              : "border-[var(--border-hairline)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
          }`}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.75} />
          <span>جزئیات</span>
        </button>

        <Button type="submit" size="sm" loading={saving} disabled={!title.trim()}>
          <Plus className="h-3.5 w-3.5" strokeWidth={2} />
          <span>ثبت تسک</span>
        </Button>
      </div>

      {showOptions && (
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border-hairline)]">
          <select
            aria-label="مسئول"
            value={assigneeId}
            onChange={(e) => setAssigneeId(e.target.value)}
            className="h-8 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs outline-none"
          >
            <option value="">مسئول: تعیین‌نشده</option>
            {me?.members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.fullName}
              </option>
            ))}
          </select>

          <select
            aria-label="اولویت"
            value={priority}
            onChange={(e) => setPriority(e.target.value as TaskPriority)}
            className="h-8 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs outline-none"
          >
            <option value="normal">اولویت عادی</option>
            <option value="high">اولویت زیاد</option>
            <option value="low">اولویت کم</option>
          </select>

          <JalaliDatePicker value={deadline} onChange={setDeadline} compact />

          {tags.length > 0 && (
            <select
              aria-label="رویداد مرتبط"
              value={tagId}
              onChange={(e) => setTagId(e.target.value)}
              className="h-8 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs outline-none max-w-[160px]"
            >
              <option value="">بدون رویداد</option>
              {tags.map((tg) => (
                <option key={tg.id} value={tg.id}>
                  {tg.name}
                </option>
              ))}
            </select>
          )}
        </div>
      )}
    </form>
  );
}
