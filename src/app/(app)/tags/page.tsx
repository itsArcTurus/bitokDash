"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Plus, Tag, Trash2 } from "lucide-react";
import { useApp } from "@/components/providers/app-context";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { toPersianDigits } from "@/lib/jalali";

interface TagItem {
  id: string;
  name: string;
  bitId: string | null;
  bitName: string | null;
  description: string;
  color: string;
  participatingBits?: Array<{ id: string; name: string; color: string }>;
  stats: { total: number; completed: number; progress: number };
}

export default function TagsPage() {
  const { me, selectedTermId } = useApp();
  const { showToast } = useToast();
  const [tags, setTags] = useState<TagItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);

  const [name, setName] = useState("");
  const [bitId, setBitId] = useState<string>("");
  const [description, setDescription] = useState("");
  const [color, setColor] = useState("#0D9488");

  const loadTags = useCallback(async () => {
    if (!selectedTermId) return;
    try {
      const res = await fetch(
        `/api/tags?termId=${encodeURIComponent(selectedTermId)}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const d = await res.json();
        setTags(d.tags ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [selectedTermId]);

  useEffect(() => {
    loadTags();
  }, [loadTags]);

  const canCreate =
    Boolean(me?.permissions.isSecretary) ||
    (me?.permissions.coordinatedBitIds.length ?? 0) > 0;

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
          <Button onClick={() => setOpen(true)}>
            <Plus className="h-4 w-4" strokeWidth={1.75} />
            <span>ساخت تگ رویداد</span>
          </Button>
        )}
      </div>

      {loading ? (
        <Skeleton className="h-64 rounded-2xl" />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {tags.map((tg) => (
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
                      href={`/tasks?tagId=${tg.id}`}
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

                <div className="mt-2 flex flex-wrap gap-1.5">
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

                {tg.description && (
                  <p className="mt-2.5 text-xs text-[var(--ink-muted)] leading-5">
                    {tg.description}
                  </p>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-1.5 tabular-nums">
                  <span className="text-[var(--ink-muted)]">
                    {toPersianDigits(tg.stats.completed)} از{" "}
                    {toPersianDigits(tg.stats.total)} تسک
                  </span>
                  <span className="font-bold">{toPersianDigits(tg.stats.progress)}٪</span>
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
            </div>
          ))}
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
