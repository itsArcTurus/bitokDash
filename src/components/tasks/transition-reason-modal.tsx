"use client";

import React, { useEffect, useState } from "react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import {
  BLOCK_CATEGORIES,
  CANCEL_CATEGORIES,
  PAUSE_CATEGORIES,
  type TaskStatus,
} from "@/lib/constants";
import type { HydratedTask } from "@/lib/task-queries";

export interface TransitionModalSubmit {
  status: "blocked" | "pause_requested" | "cancelled";
  blockedByTaskId?: string | null;
  blockCategory?: string;
  blockReason?: string;
  pauseCategory?: string;
  pauseReason?: string;
  cancelCategory?: string;
  cancelReason?: string;
}

export function TransitionReasonModal({
  open,
  targetStatus,
  task,
  candidateBlockers,
  onClose,
  onConfirm,
}: {
  open: boolean;
  targetStatus: "blocked" | "pause_requested" | "cancelled" | null;
  task: HydratedTask | null;
  candidateBlockers: HydratedTask[];
  onClose: () => void;
  onConfirm: (payload: TransitionModalSubmit) => Promise<void>;
}) {
  const [blockedByTaskId, setBlockedByTaskId] = useState<string>("");
  const [category, setCategory] = useState<string>("");
  const [reason, setReason] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !targetStatus) return;
    setBlockedByTaskId("");
    setReason("");
    setError(null);
    if (targetStatus === "blocked") setCategory("task_dependency");
    if (targetStatus === "pause_requested") setCategory("time_conflict");
    if (targetStatus === "cancelled") setCategory("no_longer_needed");
  }, [open, targetStatus]);

  if (!targetStatus || !task) return null;

  const titles: Record<typeof targetStatus, string> = {
    blocked: "توقف تسک و ثبت علت مانع",
    pause_requested: "ثبت درخواست وقفه / انصراف",
    cancelled: "لغو تسک و ثبت دلیل",
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (targetStatus === "blocked") {
      if (!blockedByTaskId && reason.trim().length < 5) {
        setError(
          "لطفاً تسک مسدودکننده را انتخاب کنید یا توضیح مانع (حداقل ۵ کاراکتر) را بنویسید."
        );
        return;
      }
    } else if (reason.trim().length < 3) {
      setError("نوشتن دلیل واضح برای این تغییر وضعیت الزامی است.");
      return;
    }

    setSubmitting(true);
    try {
      if (targetStatus === "blocked") {
        await onConfirm({
          status: "blocked",
          blockedByTaskId: blockedByTaskId || null,
          blockCategory: category,
          blockReason: reason.trim(),
        });
      } else if (targetStatus === "pause_requested") {
        await onConfirm({
          status: "pause_requested",
          pauseCategory: category,
          pauseReason: reason.trim(),
        });
      } else {
        await onConfirm({
          status: "cancelled",
          cancelCategory: category,
          cancelReason: reason.trim(),
        });
      }
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "خطا در ثبت وضعیت.");
    } finally {
      setSubmitting(false);
    }
  };

  const categories =
    targetStatus === "blocked"
      ? BLOCK_CATEGORIES
      : targetStatus === "pause_requested"
        ? PAUSE_CATEGORIES
        : CANCEL_CATEGORIES;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={titles[targetStatus]}
      subtitle={task.title}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {targetStatus === "blocked" && (
          <div>
            <label className="block text-xs font-medium text-[var(--ink-primary)] mb-1.5">
              اگر به خاطر تسک دیگری متوقف شده، انتخابش کنید (اختیاری)
            </label>
            <select
              value={blockedByTaskId}
              onChange={(e) => {
                setBlockedByTaskId(e.target.value);
                if (e.target.value) setCategory("task_dependency");
              }}
              className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs outline-none focus:border-[var(--accent)]"
            >
              <option value="">— وابسته به تسک دیگر نیست (مسئله بیرونی/مدیریتی) —</option>
              {candidateBlockers
                .filter(
                  (c) =>
                    c.id !== task.id &&
                    c.status !== "completed" &&
                    c.status !== "cancelled"
                )
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    [{c.bitName}] {c.title}
                  </option>
                ))}
            </select>
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-[var(--ink-primary)] mb-1.5">
            دسته‌بندی علت
          </label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs outline-none focus:border-[var(--accent)]"
          >
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-[var(--ink-primary)] mb-1.5">
            {targetStatus === "blocked"
              ? "شرح مسئله یا توضیح مانع"
              : targetStatus === "pause_requested"
                ? "دلیل درخواست وقفه / انصراف (برای تصمیم کوردینیتور و دبیر)"
                : "دلیل لغو شدن تسک"}
          </label>
          <textarea
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="توضیح شفاف و کوتاه بنویسید..."
            className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-xs leading-5 outline-none focus:border-[var(--accent)]"
          />
        </div>

        {error && (
          <div className="rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            انصراف
          </Button>
          <Button type="submit" loading={submitting}>
            ثبت وضعیت
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function statusNeedsReasonModal(status: TaskStatus): status is "blocked" | "pause_requested" | "cancelled" {
  return status === "blocked" || status === "pause_requested" || status === "cancelled";
}
