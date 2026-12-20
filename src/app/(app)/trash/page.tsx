"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Lock, RotateCcw, Trash2 } from "lucide-react";
import { useApp } from "@/components/providers/app-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { formatJalali } from "@/lib/jalali";

interface DeletedTrashItem {
  id: string;
  kind: "event_task" | "standalone";
  title: string;
  scopeTitle: string;
  roleTitle: string | null;
  deletedAt: string | null;
}

export default function TrashPage() {
  const { me } = useApp();
  const { showToast } = useToast();
  const [items, setItems] = useState<DeletedTrashItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  const canViewTrash = Boolean(me?.permissions.canViewTrash);

  const loadTrash = useCallback(async () => {
    if (!canViewTrash) {
      setItems([]);
      setLoading(false);
      return;
    }
    try {
      const [evRes, stRes] = await Promise.all([
        fetch("/api/planning", { cache: "no-store" }),
        fetch("/api/standalone-tasks?deleted=true", { cache: "no-store" }),
      ]);
      const nextItems: DeletedTrashItem[] = [];
      if (evRes.ok) {
        const d = await evRes.json();
        for (const t of d.removed ?? []) {
          nextItems.push({
            id: t.id,
            kind: "event_task",
            title: t.title,
            scopeTitle: t.eventTitle || "رویداد",
            roleTitle: t.roleTitle ?? null,
            deletedAt: t.deletedAt ?? null,
          });
        }
      }
      if (stRes.ok) {
        const d = await stRes.json();
        for (const t of d.tasks ?? []) {
          nextItems.push({
            id: t.id,
            kind: "standalone",
            title: t.title,
            scopeTitle: t.bitTitle || "تسک تکی",
            roleTitle: null,
            deletedAt: t.deletedAt ?? null,
          });
        }
      }
      nextItems.sort((a, b) =>
        (b.deletedAt ?? "").localeCompare(a.deletedAt ?? "")
      );
      setItems(nextItems);
    } finally {
      setLoading(false);
    }
  }, [canViewTrash]);

  useEffect(() => {
    void loadTrash();
  }, [loadTrash]);

  const handleRestore = async (item: DeletedTrashItem) => {
    setRestoringId(item.id);
    try {
      const res =
        item.kind === "event_task"
          ? await fetch("/api/planning", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action: "restore", id: item.id }),
            })
          : await fetch(`/api/standalone-tasks/${encodeURIComponent(item.id)}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action: "restore" }),
            });
      if (res.ok) {
        showToast("تسک با موفقیت بازیابی شد.", "success");
        window.dispatchEvent(new Event("bitok:data-changed"));
        await loadTrash();
      } else {
        const d = await res.json().catch(() => ({}));
        showToast(d.error || "بازیابی ناموفق بود.", "error");
      }
    } finally {
      setRestoringId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-[var(--ink-primary)]">
          حذف امن و بازیابی تسک‌ها
        </h1>
        <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
          دبیر، هد بیت، کوردینیتور و منتور می‌توانند تسک‌های حذف‌شدهٔ محدودهٔ تحت مسئولیت خود را بازیابی کنند.
        </p>
      </div>

      {!canViewTrash ? (
        <EmptyState
          icon={Lock}
          title="دسترسی به بخش حذف‌شده‌ها ندارید"
          description="مشاهده و بازیابی تسک‌های حذف‌شده فقط در محدودهٔ اختیارات دبیر، هد بیت، کوردینیتور و منتور فعال است."
        />
      ) : loading ? (
        <Skeleton className="h-56 rounded-2xl" />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Trash2}
          title="بخش حذف‌شده‌ها خالی است"
          description="هیچ تسک حذف‌شده‌ای در محدودهٔ دسترسی شما برای بازیابی وجود ندارد."
        />
      ) : (
        <div className="divide-y divide-[var(--border-hairline)] rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
          {items.map((t) => (
            <div
              key={`${t.kind}-${t.id}`}
              className="flex flex-wrap items-center justify-between gap-3 p-4"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-[var(--accent)]" />
                  <span className="text-sm font-semibold text-[var(--ink-primary)]">
                    {t.title}
                  </span>
                  <Badge className="bg-[var(--bg-recessed)] text-[var(--ink-muted)] border-[var(--border-hairline)]">
                    {t.kind === "standalone" ? "تسک تکی" : "تسک رویداد"}
                  </Badge>
                </div>
                <div className="mt-1 text-xs text-[var(--ink-muted)]">
                  {t.scopeTitle}
                  {t.roleTitle ? ` · ${t.roleTitle}` : ""}
                  {t.deletedAt ? (
                    <>
                      {" "}
                      · حذف‌شده در تاریخ{" "}
                      <span className="tabular-nums">
                        {formatJalali(t.deletedAt, "long")}
                      </span>
                    </>
                  ) : null}
                </div>
              </div>
              <Button
                size="sm"
                variant="outline"
                loading={restoringId === t.id}
                onClick={() => void handleRestore(t)}
              >
                <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>بازیابی تسک</span>
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
