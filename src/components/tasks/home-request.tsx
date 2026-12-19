"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import type { HomeData } from "@/lib/system-home";
import { formatJalali } from "@/lib/jalali";

type Decision = "approved" | "rejected" | "reassigned";

export function HomeRequest({ task, onClose, refresh }: {
  task: HomeData["attentionTasks"][number];
  onClose: () => void;
  refresh: () => Promise<void>;
}) {
  const { showToast } = useToast();
  const [decision, choose] = useState<Decision>("approved");
  const [assignee, select] = useState("");
  const [note, setNote] = useState("");
  const [talked, confirmTalk] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const request = task.request;
  if (!request) return null;
  const pause = request.kind === "pause";
  const valid = decision === "approved" || (decision === "reassigned" ? !!assignee : talked);
  const options = [
    ["approved", "تأیید"], ["rejected", "رد"], ["reassigned", "واگذاری به دیگری"],
  ] as const;
  const field = "w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5 text-sm text-[var(--ink-primary)]";
  async function submit() {
    if (!request?.canReview || !valid || saving) return;
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/requests/" + encodeURIComponent(request.id) + "/resolve", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, decisionNote: note.trim(),
          newAssigneeId: decision === "reassigned" ? assignee : undefined }),
      });
      if (!res.ok) {
        const message = (await res.json().catch(() => ({}))).error || "ثبت تصمیم ناموفق بود.";
        if ([403, 404, 409].includes(res.status)) {
          showToast(message, "error");
          onClose();
          await refresh();
        } else setError(message);
        return;
      }
      showToast(decision === "reassigned" ? "تسک واگذار شد." : decision === "rejected"
        ? "درخواست رد شد." : pause ? "تسک متوقف شد." : "انصراف ثبت شد و تسک بدون مسئول است.", "success");
      onClose();
      window.dispatchEvent(new Event("bitok:data-changed"));
    } catch {
      setError("ارتباط برقرار نشد. وضعیت درخواست را دوباره بررسی کنید.");
    } finally { setSaving(false); }
  }
  return (
    <Modal open onClose={() => { if (!saving) onClose(); }}
      title={pause ? "درخواست وقفه" : "درخواست انصراف"} subtitle={task.title}>
      <div className="space-y-4 text-sm text-[var(--ink-primary)]">
        <p className="text-xs text-[var(--ink-muted)]">
          {task.assigneeName} · {task.tags[0]?.name ?? task.bitName} · {formatJalali(request.createdAt, "short")}
        </p>
        {request.reason && <p className="whitespace-pre-wrap break-words rounded-xl bg-[var(--bg-recessed)] p-3 leading-7">{request.reason}</p>}
        {!request.canReview ? <p>در انتظار تصمیم مسئول رسیدگی</p> : (
          <fieldset disabled={saving} className="space-y-4">
            <legend className="mb-2 font-semibold">تصمیم شما</legend>
            <div className="flex flex-wrap gap-2">
              {options.map(([value, label]) => (
                <Button key={value} aria-pressed={decision === value} size="sm"
                  variant={decision === value ? "primary" : "secondary"}
                  onClick={() => { choose(value); setError(""); }}>{label}</Button>
              ))}
            </div>
            <div aria-live="polite" className="text-xs leading-6 text-[var(--ink-muted)]">
              {decision === "approved" ? (pause
                ? "تسک تا زمان ازسرگیری متوقف می‌شود و مسئول فعلی حفظ می‌شود."
                : "مسئول فعلی کنار می‌رود و تسک تا تعیین جایگزین بدون مسئول می‌ماند.")
                : decision === "rejected" ? (
                  <label className="flex items-start gap-2">
                    <input type="checkbox" className="mt-1" checked={talked} onChange={e => confirmTalk(e.target.checked)} />
                    گفت‌وگوی حضوری انجام شد. مسئول و وضعیت فعلی تسک حفظ می‌شوند.
                  </label>
                ) : request.candidates.length ? (
                  <label>مسئول جدید · تسک در وضعیت «در حال انجام» قرار می‌گیرد.
                    <select className={field} value={assignee} onChange={e => select(e.target.value)}>
                      <option value="">انتخاب عضو هم‌نقش</option>
                      {request.candidates.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </label>
                ) : "عضو هم‌نقش دیگری در این دایره در دسترس نیست."}
            </div>
            <textarea aria-label="توضیح تصمیم" className={field} maxLength={1000} rows={2}
              value={note} onChange={e => setNote(e.target.value)} placeholder="توضیح برای درخواست‌دهنده (اختیاری)" />
            {error && <p role="alert" className="text-rose-600">{error}</p>}
            <div className="flex items-center justify-end gap-2">
              <Button variant="ghost" onClick={onClose}>بازگشت</Button>
              <Button variant={decision === "rejected" ? "danger" : "primary"} onClick={submit} loading={saving} disabled={!valid}>
                {decision === "reassigned" ? "ثبت واگذاری" : decision === "rejected" ? "ثبت رد درخواست" : pause ? "تأیید و توقف تسک" : "تأیید انصراف"}
              </Button>
            </div>
          </fieldset>
        )}
      </div>
    </Modal>
  );
}
