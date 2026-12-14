"use client";

import React, { useEffect, useState } from "react";
import { Plus } from "lucide-react";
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

  const manageableBits = (me?.bits ?? []).filter(
    (b) =>
      me?.permissions.isSecretary ||
      me?.permissions.coordinatedBitIds.includes(b.id)
  );

  const [title, setTitle] = useState("");
  const [bitId, setBitId] = useState("");
  const [assigneeId, setAssigneeId] = useState("");
  const [priority, setPriority] = useState<TaskPriority>("normal");
  const [deadline, setDeadline] = useState<string | null>(null);
  const [tagId, setTagId] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!bitId && manageableBits.length > 0) {
      setBitId(manageableBits[0].id);
    }
  }, [bitId, manageableBits]);

  if (manageableBits.length === 0) return null;

  const activeTerm = me?.terms.find((t) => t.id === selectedTermId);
  if (activeTerm && !activeTerm.isActive) return null;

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
      showToast("تسک در چند ثانیه ثبت شد.", "success");
      await onCreated();
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 flex flex-wrap items-center gap-2 shadow-xs"
    >
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="ساخت سریع تسک: عنوان را بنویسید و Enter بزنید..."
        className="h-9 flex-1 min-w-[220px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs font-medium text-[var(--ink-primary)] placeholder:text-[var(--ink-subtle)] outline-none focus:border-[var(--accent)]"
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

      <select
        aria-label="مسئول"
        value={assigneeId}
        onChange={(e) => setAssigneeId(e.target.value)}
        className="h-9 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs outline-none"
      >
        <option value="">بدون مسئول</option>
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
        className="h-9 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs outline-none"
      >
        <option value="normal">اولویت عادی</option>
        <option value="high">اولویت زیاد</option>
        <option value="low">اولویت کم</option>
      </select>

      <JalaliDatePicker value={deadline} onChange={setDeadline} compact />

      {tags.length > 0 && (
        <select
          aria-label="تگ رویداد"
          value={tagId}
          onChange={(e) => setTagId(e.target.value)}
          className="h-9 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs outline-none max-w-[140px]"
        >
          <option value="">بدون تگ</option>
          {tags.map((tg) => (
            <option key={tg.id} value={tg.id}>
              {tg.name}
            </option>
          ))}
        </select>
      )}

      <Button type="submit" size="md" loading={saving} disabled={!title.trim()}>
        <Plus className="h-4 w-4" strokeWidth={1.75} />
        <span>افزودن</span>
      </Button>
    </form>
  );
}
