"use client";

import React, { useEffect, useState } from "react";
import { motion } from "motion/react";
import { Check, Link2, Plus, Sparkles, Trash2, Wand2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { JalaliDatePicker } from "@/components/ui/jalali-date-picker";
import { useApp } from "@/components/providers/app-context";
import { useToast } from "@/components/ui/toast";
import { toPersianDigits } from "@/lib/jalali";

interface ProposedTaskRow {
  tempId: string;
  selected: boolean;
  title: string;
  description: string;
  bitId: string;
  priority: "low" | "normal" | "high";
  relativeDaysFromNow: number;
  deadline: string | null;
  dependsOnTempId: string | null;
  assigneeId: string;
  subtasks: string[];
}

export function AiDecomposeModal({
  open,
  onClose,
  onCreated,
  initialGoal,
  initialBitId,
  v2Mode = false,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (createdTagId?: string | null) => Promise<void> | void;
  initialGoal?: string;
  initialBitId?: string | null;
  v2Mode?: boolean;
}) {
  const { me } = useApp();
  const { showToast } = useToast();

  const manageableBits = (me?.bits ?? []).filter(
    (b) =>
      me?.permissions.isSecretary ||
      me?.permissions.coordinatedBitIds.includes(b.id)
  );
  const manageableEvents = (me?.circles ?? [])
    .filter(
      (c) =>
        (c.kind === "event" || c.kind === "workgroup") &&
        c.status === "active" &&
        c.permissions.canManageCircle
    )
    .map((c) => ({ id: c.id, name: c.title, parentId: c.parentId }));
  const canCreateNewEvent =
    Boolean(me?.permissions.isSecretary) || manageableBits.length > 0;

  const [goal, setGoal] = useState("");
  const [bitId, setBitId] = useState("");
  const [tagId, setTagId] = useState("");
  const [newProjectName, setNewProjectName] = useState("");
  const [targetDeadline, setTargetDeadline] = useState<string | null>(null);
  const [tags, setTags] = useState<Array<{ id: string; name: string }>>([]);

  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [summary, setSummary] = useState("");
  const [source, setSource] = useState<string>("");
  const [proposals, setProposals] = useState<ProposedTaskRow[]>([]);

  const firstBitId = manageableBits[0]?.id ?? "";

  useEffect(() => {
    if (!open) return;
    if (initialGoal) setGoal(initialGoal);
    setBitId((prev) => initialBitId || prev || firstBitId);
    if (v2Mode) {
      const evs = manageableEvents.map((c) => ({ id: c.id, name: c.name }));
      setTags(evs);
      if (!canCreateNewEvent && evs.length > 0) {
        setTagId((prev) => prev || evs[0].id);
      }
      return;
    }
    fetch("/api/tags", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { tags: [] }))
      .then((d) => setTags(d.tags ?? []))
      .catch(() => {});
  }, [open, firstBitId, initialGoal, initialBitId, v2Mode, manageableEvents, canCreateNewEvent]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetCircleId = v2Mode ? tagId || bitId : bitId;
    if (!goal.trim() || !targetCircleId) return;
    setGenerating(true);
    try {
      const res = await fetch("/api/ai/decompose", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          goal: goal.trim(),
          ...(v2Mode ? { circleId: targetCircleId } : { bitId, tagId: tagId || null }),
          targetDeadline,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "خطا در تحلیل هدف.", "error");
        return;
      }
      setSummary(data.summary);
      setSource(data.source);
      const allBits = me?.bits ?? [];
      setProposals(
        ((data.tasks ?? []) as Array<
          Omit<ProposedTaskRow, "selected" | "assigneeId" | "bitId" | "deadline"> & {
            suggestedBitName?: string | null;
            suggestedBitId?: string | null;
            suggestedAssigneeId?: string | null;
          }
        >).map((t) => {
          const matchedBit = t.suggestedBitName
            ? allBits.find(
                (b) => b.name.toLowerCase() === t.suggestedBitName!.toLowerCase()
              )
            : undefined;
          const d = new Date();
          d.setDate(d.getDate() + (t.relativeDaysFromNow || 5));
          return {
            ...t,
            selected: true,
            bitId: t.suggestedBitId ?? matchedBit?.id ?? bitId,
            deadline: d.toISOString(),
            assigneeId: t.suggestedAssigneeId ?? "",
          };
        })
      );
    } finally {
      setGenerating(false);
    }
  };

  const handleBatchCreate = async () => {
    const selected = proposals.filter((p) => p.selected);
    if (selected.length === 0) return;

    setSaving(true);
    try {
      if (v2Mode) {
        let targetEventId = tagId;
        if (!targetEventId) {
          if (newProjectName.trim().length < 2 || !bitId || !me?.user.id) {
            showToast("لطفاً یک رویداد انتخاب کنید یا نام رویداد جدید را وارد کنید.", "error");
            return;
          }
          const cRes = await fetch("/api/circles", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              parentId: bitId,
              kind: "event",
              title: newProjectName.trim(),
              description: goal.trim(),
              ownerId: me.user.id,
            }),
          });
          const cd = await cRes.json().catch(() => ({}));
          if (!cRes.ok || !cd.id) {
            showToast(cd.error || "ساخت رویداد جدید ناموفق بود.", "error");
            return;
          }
          targetEventId = cd.id;
        }

        let createdCount = 0;
        for (const p of selected) {
          const d = new Date();
          d.setDate(d.getDate() + (p.relativeDaysFromNow || 5));
          const tRes = await fetch(`/api/circles/${encodeURIComponent(targetEventId)}/tasks`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              title: p.title,
              description: p.description,
              assigneeId: p.assigneeId || null,
              dueAt: p.deadline || d.toISOString(),
            }),
          });
          const td = await tRes.json().catch(() => ({}));
          if (tRes.ok && td.id) {
            createdCount += 1;
            for (const subTitle of p.subtasks) {
              if (!subTitle.trim()) continue;
              await fetch(`/api/tasks/${encodeURIComponent(td.id)}/subtasks`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ title: subTitle.trim() }),
              }).catch(() => {});
            }
          }
        }
        if (createdCount === 0) {
          showToast("هیچ تسکی ثبت نشد (احتمالاً مسئول انتخاب‌شده عضو دایره نیست).", "error");
          return;
        }
        showToast(`${toPersianDigits(createdCount)} تسک با موفقیت در رویداد ثبت شد.`, "success");
        setProposals([]);
        setGoal("");
        setNewProjectName("");
        onClose();
        await onCreated(targetEventId);
        return;
      }

      const selectedIds = new Set(selected.map((s) => s.tempId));
      const payload = {
        bitId,
        tagIds: tagId ? [tagId] : [],
        newProjectTagName: !tagId && newProjectName.trim().length >= 2 ? newProjectName.trim() : undefined,
        tasks: selected.map((p) => {
          const d = new Date();
          d.setDate(d.getDate() + (p.relativeDaysFromNow || 5));
          return {
            tempId: p.tempId,
            title: p.title,
            description: p.description,
            bitId: p.bitId || bitId,
            priority: p.priority,
            assigneeId: p.assigneeId || null,
            deadline: p.deadline || d.toISOString(),
            dependsOnTempId:
              p.dependsOnTempId && selectedIds.has(p.dependsOnTempId)
                ? p.dependsOnTempId
                : null,
            subtasks: p.subtasks,
          };
        }),
      };

      const res = await fetch("/api/tasks/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "ثبت تسک‌ها ناموفق بود.", "error");
        return;
      }
      showToast(
        `${toPersianDigits(data.createdCount)} تسک با موفقیت ایجاد شد.`,
        "success"
      );
      setProposals([]);
      setGoal("");
      setNewProjectName("");
      onClose();
      await onCreated(data.tagId ?? (tagId || null));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="ساخت پروژه یا رویداد با هوش مصنوعی"
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-5">
        <form onSubmit={handleGenerate} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-[var(--ink-primary)] mb-1.5">
              هدف کلی یا مسئله را بنویسید
            </label>
            <textarea
              required
              rows={3}
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              placeholder="مثلاً: می‌خواهیم ماه آینده یک بوت‌کمپ ۲ روزه هوش مصنوعی برای دانشجویان ورودی برگزار کنیم و ثبت‌نام و اطلاع‌رسانی کامل انجام شود..."
              className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-xs leading-6 outline-none focus:border-[var(--accent)]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {(!v2Mode || canCreateNewEvent) && (
              <div>
                <label className="block text-xs font-medium text-[var(--ink-primary)] mb-1">
                  بیت اصلی
                </label>
                <select
                  value={bitId}
                  onChange={(e) => setBitId(e.target.value)}
                  className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs"
                >
                  {manageableBits.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-[var(--ink-primary)] mb-1">
                رویداد / پروژه
              </label>
              <div className="flex gap-1.5">
                <select
                  value={tagId}
                  onChange={(e) => setTagId(e.target.value)}
                  className="h-9 flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs"
                >
                  {(!v2Mode || canCreateNewEvent) && (
                    <option value="">ساخت پروژه جدید</option>
                  )}
                  {tags.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
                {!tagId && (!v2Mode || canCreateNewEvent) && (
                  <input
                    value={newProjectName}
                    onChange={(e) => setNewProjectName(e.target.value)}
                    placeholder="نام پروژه..."
                    className="h-9 w-28 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs"
                  />
                )}
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--ink-primary)] mb-1">
                ددلاین هدف نهایی (اختیاری)
              </label>
              <JalaliDatePicker
                value={targetDeadline}
                onChange={setTargetDeadline}
                placeholder="انتخاب تاریخ رویداد"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <Button type="submit" loading={generating}>
              <Wand2 className="h-4 w-4" strokeWidth={1.75} />
              <span>
                {generating ? "در حال تحلیل هدف..." : "تحلیل و استخراج تسک‌ها"}
              </span>
            </Button>
          </div>
        </form>

        {proposals.length > 0 && (
          <div className="border-t border-[var(--border-hairline)] pt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--ink-primary)]">
                <Sparkles className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.75} />
                <span>{summary}</span>
              </div>
              <span className="rounded-full bg-[var(--bg-recessed)] px-2.5 py-0.5 text-[10px] text-[var(--ink-muted)]">
                {source === "fallback"
                  ? "موتور هوشمند داخلی (آفلاین)"
                  : `هوش مصنوعی (${source})`}
              </span>
            </div>
            {source === "fallback" && me?.permissions.isSecretary && (
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recessed)] px-3 py-2 text-[11px] text-[var(--ink-muted)] flex items-center justify-between gap-2">
                <span>کلید API هوش مصنوعی ثبت نشده است؛ برای اتصال به Gemini رایگان به تنظیمات بروید.</span>
                <a href="/settings#ai-settings" className="text-[var(--accent)] font-semibold hover:underline shrink-0">
                  تنظیم کلید API
                </a>
              </div>
            )}

            <div className="space-y-2.5">
              {proposals.map((p, idx) => (
                <motion.div
                  key={p.tempId}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: idx * 0.04 }}
                  className={`rounded-xl border p-3 transition-colors ${
                    p.selected
                      ? "border-[var(--border-strong)] bg-[var(--bg-canvas)]"
                      : "border-[var(--border-hairline)] bg-[var(--bg-recessed)]/40 opacity-60"
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        setProposals((prev) =>
                          prev.map((x) =>
                            x.tempId === p.tempId
                              ? { ...x, selected: !x.selected }
                              : x
                          )
                        )
                      }
                      className={`mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border cursor-pointer ${
                        p.selected
                          ? "bg-[var(--accent)] border-[var(--accent)] text-white"
                          : "border-[var(--border-strong)] bg-[var(--bg-surface)]"
                      }`}
                    >
                      {p.selected && <Check className="h-3.5 w-3.5" strokeWidth={2} />}
                    </button>

                    <div className="flex-1 space-y-2">
                      <input
                        value={p.title}
                        onChange={(e) =>
                          setProposals((prev) =>
                            prev.map((x) =>
                              x.tempId === p.tempId
                                ? { ...x, title: e.target.value }
                                : x
                            )
                          )
                        }
                        className="w-full bg-transparent text-xs font-bold text-[var(--ink-primary)] outline-none border-b border-transparent focus:border-[var(--accent)] pb-0.5"
                      />

                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <select
                          aria-label="بیت تسک"
                          value={p.bitId}
                          onChange={(e) =>
                            setProposals((prev) =>
                              prev.map((x) =>
                                x.tempId === p.tempId
                                  ? { ...x, bitId: e.target.value }
                                  : x
                              )
                            )
                          }
                          className="h-7 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2"
                        >
                          {(me?.bits ?? []).map((b) => (
                            <option key={b.id} value={b.id}>
                              بیت: {b.name}
                            </option>
                          ))}
                        </select>

                        <select
                          value={p.priority}
                          onChange={(e) =>
                            setProposals((prev) =>
                              prev.map((x) =>
                                x.tempId === p.tempId
                                  ? {
                                      ...x,
                                      priority: e.target.value as
                                        | "low"
                                        | "normal"
                                        | "high",
                                    }
                                  : x
                              )
                            )
                          }
                          className="h-7 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2"
                        >
                          <option value="high">اولویت زیاد</option>
                          <option value="normal">اولویت عادی</option>
                          <option value="low">اولویت کم</option>
                        </select>

                        <select
                          value={p.assigneeId}
                          onChange={(e) =>
                            setProposals((prev) =>
                              prev.map((x) =>
                                x.tempId === p.tempId
                                  ? { ...x, assigneeId: e.target.value }
                                  : x
                              )
                            )
                          }
                          className="h-7 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2"
                        >
                          <option value="">بدون مسئول (واگذاری بعدی)</option>
                          {me?.members.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.fullName}
                            </option>
                          ))}
                        </select>

                        <JalaliDatePicker
                          value={p.deadline}
                          onChange={(val) =>
                            setProposals((prev) =>
                              prev.map((x) =>
                                x.tempId === p.tempId ? { ...x, deadline: val } : x
                              )
                            )
                          }
                          compact
                        />

                        {p.dependsOnTempId && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 dark:bg-rose-950/50 px-2 py-0.5 text-[10px] text-rose-700 dark:text-rose-300">
                            <Link2 className="h-3 w-3" strokeWidth={1.75} />
                            وابسته به مرحله{" "}
                            {toPersianDigits(
                              proposals.findIndex(
                                (x) => x.tempId === p.dependsOnTempId
                              ) + 1
                            )}
                          </span>
                        )}

                        <button
                          type="button"
                          onClick={() =>
                            setProposals((prev) =>
                              prev
                                .filter((x) => x.tempId !== p.tempId)
                                .map((x) =>
                                  x.dependsOnTempId === p.tempId
                                    ? { ...x, dependsOnTempId: null }
                                    : x
                                )
                            )
                          }
                          title="حذف این تسک پیشنهادی"
                          className="inline-flex items-center justify-center h-7 w-7 rounded-md text-[var(--ink-muted)] hover:bg-rose-500/12 hover:text-rose-600 transition-colors cursor-pointer mr-auto"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      {p.subtasks.length > 0 && (
                        <div className="text-[11px] text-[var(--ink-muted)]">
                          مراحل: {p.subtasks.join(" · ")}
                        </div>
                      )}
                    </div>
                  </div>
                </motion.div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  const nextId = `manual-${Date.now()}`;
                  const d = new Date();
                  d.setDate(d.getDate() + 3);
                  setProposals((prev) => [
                    ...prev,
                    {
                      tempId: nextId,
                      selected: true,
                      title: "تسک جدید",
                      description: "",
                      bitId: bitId || manageableBits[0]?.id || "",
                      priority: "normal",
                      relativeDaysFromNow: 3,
                      deadline: targetDeadline || d.toISOString(),
                      dependsOnTempId: null,
                      assigneeId: "",
                      subtasks: [],
                    },
                  ]);
                }}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>+ افزودن تسک دستی به لیست</span>
              </Button>

              <div className="flex items-center gap-2">
                <Button variant="ghost" onClick={onClose}>
                  انصراف
                </Button>
                <Button onClick={handleBatchCreate} loading={saving}>
                  ساخت {toPersianDigits(proposals.filter((p) => p.selected).length)} تسک انتخاب‌شده
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
