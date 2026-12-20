"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpLeft,
  CalendarPlus,
  CheckCircle2,
  FolderKanban,
  GitBranch,
  Handshake,
  Search,
} from "lucide-react";
import { useApp } from "@/components/providers/app-context";
import { useToast } from "@/components/ui/toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { toPersianDigits } from "@/lib/jalali";

interface V2Circle {
  id: string;
  parentId: string | null;
  kind: "association" | "bit" | "event" | "workgroup";
  title: string;
  description: string;
  slug: string | null;
  termId: string | null;
  ownerId: string;
  ownerName?: string;
  status: "active" | "completed" | "archived";
  isDirectOwner: boolean;
  permissions: { canView: boolean; canManageCircle: boolean };
}

interface V2TaskSummary {
  id: string;
  eventId: string;
  status: "in_progress" | "unassigned" | "paused" | "completed" | "cancelled";
  dueAt: string | null;
}

interface V2CollabSummary {
  id: string;
  eventId: string;
  requestingBitId: string;
  requestingBitTitle: string;
  providingBitId: string;
  providingBitTitle: string;
  mode: "outsourcing" | "mentorship";
}

const BIT_COLORS: Record<string, string> = {
  bitchallenge: "#254EDB",
  bitmedia: "#EC4899",
  bitlearn: "#0D9488",
  bitroad: "#D97706",
  bitalk: "#7C3AED",
  zerobit: "#475569",
};

export default function EventsDirectoryPage() {
  const { me, selectedTermId, refreshMe } = useApp();
  const { showToast } = useToast();

  const [circles, setCircles] = useState<V2Circle[]>([]);
  const [tasks, setTasks] = useState<V2TaskSummary[]>([]);
  const [collaborations, setCollaborations] = useState<V2CollabSummary[]>([]);
  const [pendingTaskIds, setPendingTaskIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "closed">("active");

  // Create Event Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newKind, setNewKind] = useState<"event" | "workgroup">("event");
  const [newParentId, setNewParentId] = useState("");
  const [newOwnerId, setNewOwnerId] = useState("");
  const [newMemberIds, setNewMemberIds] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const [cRes, tRes, colRes, rRes] = await Promise.all([
        fetch("/api/circles", { cache: "no-store" }),
        fetch("/api/tasks", { cache: "no-store" }),
        fetch("/api/collaborations", { cache: "no-store" }),
        fetch("/api/requests", { cache: "no-store" }),
      ]);
      if (cRes.ok) {
        const d = await cRes.json();
        setCircles(d.circles ?? []);
      }
      if (tRes.ok) {
        const d = await tRes.json();
        setTasks(d.tasks ?? []);
      }
      if (colRes.ok) {
        const d = await colRes.json();
        setCollaborations(d.collaborations ?? []);
      }
      if (rRes.ok) {
        const d = await rRes.json();
        const pending = new Set<string>(
          (d.requests ?? [])
            .filter((r: { status: string }) => r.status === "pending")
            .map((r: { taskId: string }) => r.taskId)
        );
        setPendingTaskIds(pending);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
    const onRefresh = () => void loadAll();
    window.addEventListener("bitok:data-changed", onRefresh);
    return () => window.removeEventListener("bitok:data-changed", onRefresh);
  }, [loadAll]);

  const circleById = useMemo(() => new Map(circles.map((c) => [c.id, c])), [circles]);
  const assocCircle = useMemo(
    () => circles.find((c) => c.kind === "association") ?? null,
    [circles]
  );
  const bitCircles = useMemo(() => circles.filter((c) => c.kind === "bit"), [circles]);

  const creatableParents = useMemo(() => {
    const list: Array<{ id: string; label: string }> = [];
    if (me?.permissions.isSecretary && assocCircle) {
      list.push({ id: assocCircle.id, label: `انجمن: ${assocCircle.title}` });
    }
    for (const b of bitCircles) {
      if (me?.permissions.isSecretary || b.isDirectOwner) {
        list.push({ id: b.id, label: `بیت: ${b.title}` });
      }
    }
    return list;
  }, [me?.permissions.isSecretary, assocCircle, bitCircles]);

  useEffect(() => {
    if (!modalOpen) return;
    if (!newParentId && creatableParents.length > 0) {
      setNewParentId(creatableParents[0].id);
    }
    if (!newOwnerId && me?.user.id) {
      setNewOwnerId(me.user.id);
    }
  }, [modalOpen, newParentId, creatableParents, newOwnerId, me?.user.id]);

  const eventsList = useMemo(() => {
    const q = search.trim().toLowerCase();
    return circles
      .filter((c) => (c.kind === "event" || c.kind === "workgroup") && c.permissions.canView)
      .filter((c) => {
        if (!selectedTermId) return true;
        if (selectedTermId === "legacy") return !c.termId;
        return c.termId === selectedTermId;
      })
      .filter((c) => {
        if (statusFilter === "active") return c.status === "active";
        if (statusFilter === "closed") return c.status !== "active";
        return true;
      })
      .filter((c) => !q || c.title.toLowerCase().includes(q) || c.description.toLowerCase().includes(q));
  }, [circles, selectedTermId, statusFilter, search]);

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newParentId || !newOwnerId) return;
    setCreating(true);
    try {
      const res = await fetch("/api/circles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          parentId: newParentId,
          kind: newKind,
          title: newTitle.trim(),
          description: newDesc.trim(),
          ownerId: newOwnerId,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.id) {
        showToast(d.error || "ساخت رویداد ناموفق بود.", "error");
        return;
      }
      for (const uid of newMemberIds.filter((id) => id !== newOwnerId)) {
        await fetch(`/api/circles/${encodeURIComponent(d.id)}/members`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId: uid }),
        }).catch(() => {});
      }
      showToast(`رویداد «${newTitle.trim()}» ساخته شد.`, "success");
      setNewTitle("");
      setNewDesc("");
      setNewMemberIds([]);
      setModalOpen(false);
      await loadAll();
      await refreshMe();
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[var(--ink-primary)]">
            رویدادها و کارگروه‌ها
          </h1>
          <p className="text-xs text-[var(--ink-muted)] mt-0.5">
            مدیریت رویدادهای تخصصی، مسیر بحرانی، همکاری بین بیت‌ها و تسک‌های هر دایره
          </p>
        </div>

        {creatableParents.length > 0 && (!me?.terms.length || selectedTermId === me.activeTerm?.id) && (
          <Button size="sm" onClick={() => setModalOpen(true)}>
            <CalendarPlus className="h-3.5 w-3.5" />
            <span>+ رویداد جدید</span>
          </Button>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:w-64">
          <Search className="absolute right-3 top-2.5 h-3.5 w-3.5 text-[var(--ink-muted)]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جستجوی رویداد..."
            className="h-9 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] pr-8 pl-3 text-xs outline-none focus:border-[var(--accent)]"
          />
        </div>

        <div className="inline-flex items-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recessed)] p-1 text-xs">
          {(
            [
              { key: "active", label: "فعال" },
              { key: "closed", label: "تکمیل / آرشیو" },
              { key: "all", label: "همه" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={`rounded-lg px-3 py-1 cursor-pointer transition-colors ${
                statusFilter === tab.key
                  ? "bg-[var(--bg-surface)] font-semibold text-[var(--ink-primary)] shadow-xs"
                  : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Skeleton className="h-44 rounded-2xl" />
          <Skeleton className="h-44 rounded-2xl" />
        </div>
      ) : eventsList.length === 0 ? (
        <EmptyState
          icon={FolderKanban}
          title="رویدادی در این محدوده یافت نشد"
          description="فیلتر وضعیت را تغییر دهید یا از دکمهٔ ساخت رویداد استفاده کنید."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {eventsList.map((ev) => {
            const parent = ev.parentId ? circleById.get(ev.parentId) : undefined;
            const evCollabs = collaborations.filter((c) => c.eventId === ev.id);
            const evTasks = tasks.filter((t) => t.eventId === ev.id);
            const completed = evTasks.filter((t) => t.status === "completed").length;
            const cancelled = evTasks.filter((t) => t.status === "cancelled").length;
            const effectiveTotal = Math.max(evTasks.length - cancelled, 0);
            const progress =
              effectiveTotal === 0 ? 0 : Math.round((completed / effectiveTotal) * 100);
            const attention = evTasks.filter(
              (t) =>
                t.status !== "completed" &&
                t.status !== "cancelled" &&
                (t.status === "unassigned" ||
                  t.status === "paused" ||
                  pendingTaskIds.has(t.id))
            ).length;
            const primaryColor =
              parent?.kind === "bit"
                ? BIT_COLORS[(parent.slug ?? "").toLowerCase()] ?? "#254EDB"
                : "#254EDB";

            return (
              <div
                key={ev.id}
                className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 flex flex-col justify-between gap-4 hover:border-[var(--border-strong)] transition-colors"
              >
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: primaryColor }}
                      />
                      <Link
                        href={`/events/${ev.id}`}
                        className="text-sm font-bold text-[var(--ink-primary)] hover:text-[var(--accent)] truncate"
                      >
                        {ev.title}
                      </Link>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Badge className="bg-[var(--bg-recessed)] text-[var(--ink-muted)] border-[var(--border-hairline)]">
                        {ev.kind === "workgroup" ? "کارگروه" : "رویداد"}
                      </Badge>
                      {ev.status !== "active" && (
                        <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300">
                          {ev.status === "completed" ? "تکمیل‌شده" : "آرشیوشده"}
                        </Badge>
                      )}
                    </div>
                  </div>

                  {ev.description && (
                    <p className="text-xs text-[var(--ink-muted)] line-clamp-2">
                      {ev.description}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    {parent && (
                      <span className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-recessed)] px-2 py-0.5 font-medium">
                        {parent.title}
                      </span>
                    )}
                    {evCollabs.map((c) => (
                      <span
                        key={c.id}
                        className="inline-flex items-center gap-1 rounded-full border border-[var(--accent)]/30 bg-[var(--accent-soft)]/50 px-2 py-0.5 text-[var(--accent)]"
                      >
                        <Handshake className="h-3 w-3" />
                        {c.providingBitTitle}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="space-y-3 pt-2 border-t border-[var(--border-hairline)]">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-[var(--ink-muted)] tabular-nums">
                      <span>
                        {toPersianDigits(completed)} از {toPersianDigits(effectiveTotal)} تسک ({toPersianDigits(progress)}٪)
                      </span>
                      {attention > 0 && (
                        <span className="text-amber-600 dark:text-amber-400 font-semibold">
                          {toPersianDigits(attention)} نیازمند توجه
                        </span>
                      )}
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[var(--bg-recessed)] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[var(--accent)] transition-all"
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <Link href={`/events/${ev.id}`}>
                      <Button size="sm" variant="primary" className="h-8 text-[11px]">
                        <GitBranch className="h-3.5 w-3.5" />
                        <span>مدیریت و مسیر بحرانی</span>
                      </Button>
                    </Link>
                    <Link href={`/events/${ev.id}?view=board#event-tasks`}>
                      <Button size="sm" variant="outline" className="h-8 text-[11px]">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>بورد تسک‌ها</span>
                        <ArrowUpLeft className="h-3 w-3" />
                      </Button>
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="ساخت رویداد یا کارگروه جدید"
      >
        <form onSubmit={handleCreateEvent} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-[var(--ink-muted)] mb-1">
                دایره والد
              </label>
              <select
                required
                value={newParentId}
                onChange={(e) => setNewParentId(e.target.value)}
                className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs outline-none"
              >
                {creatableParents.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--ink-muted)] mb-1">
                نوع
              </label>
              <select
                value={newKind}
                onChange={(e) => setNewKind(e.target.value as "event" | "workgroup")}
                className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs outline-none"
              >
                <option value="event">رویداد (Event)</option>
                <option value="workgroup">کارگروه (Workgroup)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--ink-muted)] mb-1">
              عنوان
            </label>
            <input
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs outline-none focus:border-[var(--accent)]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--ink-muted)] mb-1">
              مسئول (Coordinator)
            </label>
            <select
              required
              value={newOwnerId}
              onChange={(e) => setNewOwnerId(e.target.value)}
              className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs outline-none"
            >
              {(me?.members ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.fullName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--ink-muted)] mb-1">
              توضیح
            </label>
            <textarea
              rows={2}
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5 text-xs outline-none focus:border-[var(--accent)]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--ink-muted)] mb-1">
              اعضای اولیه ({toPersianDigits(newMemberIds.length)})
            </label>
            <div className="max-h-32 overflow-y-auto rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2 grid grid-cols-2 gap-1.5">
              {(me?.members ?? []).map((m) => {
                const checked = newMemberIds.includes(m.id);
                return (
                  <label key={m.id} className="flex items-center gap-2 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setNewMemberIds((prev) =>
                          checked ? prev.filter((id) => id !== m.id) : [...prev, m.id]
                        )
                      }
                    />
                    <span className="truncate">{m.fullName}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              انصراف
            </Button>
            <Button type="submit" loading={creating} disabled={!newTitle.trim()}>
              ساخت رویداد
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
