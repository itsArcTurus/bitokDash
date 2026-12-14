"use client";

import React, { useCallback, useEffect, useState } from "react";
import { RotateCcw, Trash2 } from "lucide-react";
import { useApp } from "@/components/providers/app-context";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { formatJalali } from "@/lib/jalali";
import type { HydratedTask } from "@/lib/task-queries";

export default function TrashPage() {
  const { selectedTermId } = useApp();
  const { showToast } = useToast();
  const [tasks, setTasks] = useState<HydratedTask[]>([]);
  const [loading, setLoading] = useState(true);

  const loadTrash = useCallback(async () => {
    if (!selectedTermId) return;
    try {
      const res = await fetch(
        `/api/tasks?termId=${encodeURIComponent(selectedTermId)}&deleted=true`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const d = await res.json();
        setTasks(d.tasks ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [selectedTermId]);

  useEffect(() => {
    loadTrash();
  }, [loadTrash]);

  const handleRestore = async (id: string) => {
    const res = await fetch(`/api/tasks/${id}/restore`, { method: "POST" });
    if (res.ok) {
      showToast("تسک با موفقیت بازیابی شد.", "success");
      loadTrash();
    } else {
      const d = await res.json();
      showToast(d.error || "بازیابی ناموفق بود.", "error");
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-[var(--ink-primary)]">
          حذف امن و بازیابی تسک‌ها
        </h1>
        <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
          هیچ تسکی به‌صورت تصادفی برای همیشه پاک نمی‌شود؛ دبیر و کوردینیتور بیت می‌توانند موارد حذف‌شده را برگردانند.
        </p>
      </div>

      {loading ? (
        <Skeleton className="h-56 rounded-2xl" />
      ) : tasks.length === 0 ? (
        <EmptyState
          icon={Trash2}
          title="بخش حذف‌شده‌ها خالی است"
          description="هیچ تسک حذف‌شده‌ای در این دوره برای بازیابی وجود ندارد."
        />
      ) : (
        <div className="divide-y divide-[var(--border-hairline)] rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
          {tasks.map((t) => (
            <div
              key={t.id}
              className="flex flex-wrap items-center justify-between gap-3 p-4"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: t.bitColor }}
                  />
                  <span className="text-sm font-semibold text-[var(--ink-primary)]">
                    {t.title}
                  </span>
                </div>
                <div className="mt-1 text-xs text-[var(--ink-muted)]">
                  {t.bitName} · حذف‌شده در تاریخ{" "}
                  <span className="tabular-nums">
                    {formatJalali(t.deletedAt, "long")}
                  </span>
                </div>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => handleRestore(t.id)}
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
