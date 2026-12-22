"use client";

import { useEffect, useState } from "react";
import { Check, Folder, GripVertical, Layers, Plus, Trash2, UserRound } from "lucide-react";
import { useToast } from "@/components/ui/toast";

type Step = { id: string; title: string; assigneeId: string; completed: boolean; requiresId?: string | null };
type Work = { id: string; title: string; bitId: string; bitTitle: string; status: string; steps: Step[]; stepNames: Record<string, string>; canManage: boolean; canChangeStatus: boolean };
type Bit = { id: string; name: string };
type Member = { userId: string; fullName: string; leftAt?: string; isActiveUser?: boolean };
const url = "/api/standalone-tasks";
const field = "min-w-0 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-sm focus:outline-[var(--accent)]";
const primary = "inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50";
const secondary = "inline-flex items-center gap-1 rounded-lg px-2 py-2 text-sm font-medium text-[var(--accent)] hover:bg-[var(--bg-recessed)]";
const trash = "inline-flex items-center justify-center rounded-lg p-2 text-[var(--ink-muted)] hover:bg-red-500/10 hover:text-red-600";

export function BitWorkSection({ bits, termId, canCreate }: { bits: Bit[]; termId?: string | null; canCreate: boolean }) {
  const { showToast } = useToast();
  const [work, setWork] = useState<Work[]>([]);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [createIn, setCreateIn] = useState("");
  const [editor, setEditor] = useState<Work | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const bitId = editor?.bitId;

  useEffect(() => {
    const refresh = () => setRevision(n => n + 1);
    window.addEventListener("bitok:data-changed", refresh);
    return () => window.removeEventListener("bitok:data-changed", refresh);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    fetch(url + "?termId=" + encodeURIComponent(termId ?? ""), { cache: "no-store", signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw Error();
        const data = await response.json();
        if (!controller.signal.aborted) setWork(data.tasks.filter((task: Work) => Array.isArray(task.steps)));
      }).catch(() => { if (!controller.signal.aborted) showToast("دریافت کارهای بیت انجام نشد.", "error"); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [termId, revision, showToast]);
  useEffect(() => {
    const anchor = window.location.hash.slice(1);
    if (anchor.startsWith("work-")) document.getElementById(anchor)?.scrollIntoView({ block: "center" });
  }, [work]);
  useEffect(() => {
    setMembers([]);
    if (!bitId) return;
    const controller = new AbortController();
    fetch("/api/circles/" + encodeURIComponent(bitId) + "/members", { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw Error();
        const data = await response.json();
        if (!controller.signal.aborted) setMembers(data.members.filter((m: Member) => !m.leftAt && m.isActiveUser !== false));
      }).catch(() => { if (!controller.signal.aborted) showToast("دریافت اعضای بیت انجام نشد.", "error"); });
    return () => controller.abort();
  }, [bitId, showToast]);

  async function save(method: string, body: object, path = url) {
    if (busy) return false;
    setBusy(true);
    try {
      const response = await fetch(path, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!response.ok) throw Error((await response.json()).error || "ذخیره انجام نشد.");
      window.dispatchEvent(new Event("bitok:data-changed"));
      return true;
    } catch (error) {
      showToast(error instanceof Error ? error.message : "ذخیره انجام نشد.", "error");
      return false;
    } finally { setBusy(false); }
  }
  const change = (taskId: string, action: object) => save("PATCH", { taskId, action });
  const groups = new Map<string, { name: string; items: Work[] }>();
  for (const bit of canCreate ? bits : []) groups.set(bit.id, { name: bit.name, items: [] });
  for (const item of work) {
    const group = groups.get(item.bitId) ?? { name: item.bitTitle, items: [] };
    group.items.push(item);
    groups.set(item.bitId, group);
  }

  return <main className="space-y-6">
    <h1 className="text-2xl font-bold">کارهای بیت</h1>
    {loading && <p role="status">در حال دریافت کارها…</p>}
    {!loading && !groups.size && <p className="text-[var(--ink-muted)]">کاری برای نمایش وجود ندارد.</p>}
    {Array.from(groups, ([id, group]) => <section key={id} className="overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] bg-[var(--bg-recessed)] px-4 py-3 sm:px-6">
        <h2 className="flex items-center gap-2 font-bold"><Layers size={19} className="text-[var(--accent)]" />{group.name}</h2>
        {canCreate && bits.some(bit => bit.id === id) && <button className={secondary} aria-expanded={createIn === id} onClick={() => setCreateIn(createIn === id ? "" : id)}><Plus size={16} />مجموعه جدید</button>}
      </header>
      {createIn === id && <form className="flex flex-wrap items-end gap-3 px-4 pt-4 sm:px-6" onSubmit={async e => {
        e.preventDefault();
        const title = new FormData(e.currentTarget).get("title");
        if (await save("POST", { bitId: id, title, steps: [] })) setCreateIn("");
      }}>
        <label className="flex-1 space-y-1 text-sm">نام مجموعه<input autoFocus className={field} name="title" placeholder="مثلاً آماده‌سازی پوستر معارفه" required maxLength={160} /></label>
        <button disabled={busy} className={primary}>ساخت مجموعه</button>
      </form>}
      {!group.items.length && !loading && <p className="p-5 text-sm text-[var(--ink-muted)]">هنوز مجموعه‌ای در این بیت ثبت نشده است.</p>}
      <div className="divide-y divide-[var(--border-hairline)]">{group.items.map(item => {
        const current = item.steps.find(step => !step.completed);
        const active = ["in_progress", "unassigned"].includes(item.status);
        const editable = item.canManage && (active || item.status === "completed");
        return <article key={item.id} id={"work-" + item.id} className="scroll-mt-24 space-y-4 px-4 py-5 sm:px-6"
          onDragOver={e => { if (item.canManage && e.dataTransfer.types.includes("application/bit-work")) e.preventDefault(); }}
          onDrop={e => {
            const source = e.dataTransfer.getData("application/bit-work");
            if (item.canManage && source !== item.id && group.items.some(w => w.id === source)) void change(source, { beforeId: item.id });
          }}>
          <div className="flex items-start justify-between gap-2">
            <div><h3 className="flex items-center gap-2 text-lg font-semibold"><Folder size={17} />{item.title}</h3>
              <p className="mt-1 text-xs text-[var(--ink-muted)]">{item.status === "completed" ? "تکمیل‌شده" : current ? "مسئول فعلی: " + item.stepNames[current.assigneeId] : "بدون تسک"} · {item.steps.filter(s => s.completed).length.toLocaleString("fa")} از {item.steps.length.toLocaleString("fa")} تسک تکمیل شده</p>
            </div>
            {item.canManage && <div className="flex shrink-0 items-center">
              <button draggable aria-label="جابه‌جایی مجموعه" className="cursor-grab p-2" onDragStart={e => e.dataTransfer.setData("application/bit-work", item.id)}><GripVertical size={16} /></button>
              <button disabled={busy} className={trash} aria-label={"حذف مجموعه " + item.title} onClick={() => { if (window.confirm("مجموعه «" + item.title + "» به سطل زباله منتقل شود؟")) void save("DELETE", {}, url + "/" + encodeURIComponent(item.id)); }}><Trash2 size={16} /></button>
            </div>}
          </div>
          <div className="flex items-center gap-3 text-sm">
            <progress aria-label={"پیشرفت " + item.title} className="h-2 flex-1 accent-[var(--accent)]" max={100}
              value={item.steps.length ? Math.round(100 * item.steps.filter(s => s.completed).length / item.steps.length) : item.status === "completed" ? 100 : 0} />
            <span className="tabular-nums">{(item.steps.length ? Math.round(100 * item.steps.filter(s => s.completed).length / item.steps.length) : item.status === "completed" ? 100 : 0).toLocaleString("fa")}٪</span>
          </div>
          {!!item.steps.length && <ol className="divide-y divide-[var(--border-hairline)] rounded-xl border border-[var(--border-hairline)]">{item.steps.map((step, index) => {
            const isCurrent = current?.id === step.id && active;
            const prerequisite = item.steps.find(s => s.id === step.requiresId);
            return <li key={step.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-3"
              onDragOver={e => { if (editable && active && !step.completed && e.dataTransfer.types.includes("application/bit-step")) e.preventDefault(); }}
              onDrop={e => {
                const stepId = e.dataTransfer.getData("application/bit-step");
                if (!active || !editable || step.completed || stepId === step.id || !item.steps.some(s => s.id === stepId && !s.completed)) return;
                e.preventDefault();
                const order = item.steps.filter(s => !s.completed && s.id !== stepId).map(s => s.id);
                const bounds = e.currentTarget.getBoundingClientRect();
                order.splice(order.indexOf(step.id) + Number(e.clientY > bounds.top + bounds.height / 2), 0, stepId);
                void change(item.id, { order });
              }}>
              {editable && active && !step.completed && <button draggable className="cursor-grab text-[var(--ink-muted)]" aria-label={"جابه‌جایی " + step.title} onDragStart={e => e.dataTransfer.setData("application/bit-step", step.id)}><GripVertical size={15} /></button>}
              <div className="min-w-36 flex-1"><div className="font-medium">{step.title}</div>
                <div className="mt-1 flex items-center gap-1 text-xs text-[var(--ink-muted)]"><UserRound size={13} />{item.stepNames[step.assigneeId]} · {step.completed ? "تکمیل‌شده" : isCurrent ? "نوبت فعلی" : "در صف"}</div>
              </div>
              {editable && active && !step.completed ? <label className="flex items-center gap-2 text-xs text-[var(--ink-muted)]">پیش‌نیاز
                <select className={field + " max-w-44"} disabled={busy} value={step.requiresId ?? ""} onChange={e => void change(item.id, { stepId: step.id, requiresId: e.target.value || null })}>
                  <option value="">بدون پیش‌نیاز</option>{item.steps.slice(0, index).map(s => <option key={s.id} value={s.id}>{s.title}</option>)}
                </select></label> : prerequisite && <span className="text-xs">پیش‌نیاز: {prerequisite.title}</span>}
              {isCurrent && item.canChangeStatus && <button disabled={busy} className={secondary} onClick={() => void change(item.id, { complete: step.id })}><Check size={16} />تکمیل</button>}
              {editable && <button className={trash} disabled={busy} aria-label={"حذف تسک " + step.title} onClick={() => {
                const dependents = item.steps.filter(s => s.requiresId === step.id).map(s => s.title);
                const message = "تسک «" + step.title + "» حذف شود؟" + (dependents.length ? "\nپیش‌نیاز این تسک‌ها هم برداشته می‌شود: " + dependents.join("، ") : "");
                if (window.confirm(message)) void change(item.id, { remove: step.id });
              }}><Trash2 size={16} /></button>}
            </li>;
          })}</ol>}
          {editable && <div className="flex flex-wrap items-center gap-3">
            <button className={secondary} disabled={busy || item.steps.length >= 30} aria-expanded={editor?.id === item.id} onClick={() => setEditor(editor?.id === item.id ? null : item)}><Plus size={16} />افزودن تسک</button>
            {!item.steps.length && active && <button className={secondary} disabled={busy} onClick={() => void change(item.id, { complete: "" })}>تکمیل مجموعه</button>}
          </div>}
          {editable && editor?.id === item.id && <form className="grid gap-3 rounded-xl bg-[var(--bg-recessed)] p-4 sm:grid-cols-2" onSubmit={async e => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            if (await change(item.id, { add: { title: data.get("title"), assigneeId: data.get("member"), requiresId: data.get("requires") || null } })) setEditor(null);
          }}>
            <label className="space-y-1 text-sm sm:col-span-2">عنوان تسک<input autoFocus className={field} name="title" maxLength={160} required /></label>
            <label className="space-y-1 text-sm">مسئول<select className={field} name="member" required><option value="">انتخاب مسئول</option>{members.map(m => <option key={m.userId} value={m.userId}>{m.fullName}</option>)}</select></label>
            <label className="space-y-1 text-sm">پیش‌نیاز (اختیاری)<select className={field} name="requires"><option value="">بدون پیش‌نیاز</option>{item.steps.map(s => <option key={s.id} value={s.id}>{s.title}</option>)}</select></label>
            <div className="flex gap-2 sm:col-span-2"><button disabled={busy} className={primary}>ثبت تسک</button><button type="button" className={secondary} onClick={() => setEditor(null)}>انصراف</button></div>
          </form>}
        </article>;
      })}</div>
    </section>)}
  </main>;
}
