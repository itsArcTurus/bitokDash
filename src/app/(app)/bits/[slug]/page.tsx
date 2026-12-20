"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowRight, Lock, Pencil, Trash2, UserCheck, UserPlus } from "lucide-react";
import { useApp } from "@/components/providers/app-context";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { TaskTable } from "@/components/tasks/task-table";
import { TaskDetailDrawer } from "@/components/tasks/task-detail-drawer";
import { WorkloadChart } from "@/components/dashboard/workload-chart";
import type { HydratedTask } from "@/lib/task-queries";
import { normalizeLegacyTask } from "@/lib/legacy-demo-data";
import type { MemberWorkloadRow } from "@/lib/workload-analytics";

interface BitSubSectionTag {
  id: string;
  name: string;
  color: string;
  bitId: string | null;
  mentors?: Array<{ id: string; fullName: string; avatarColor: string }>;
  teamMembers?: Array<{ id: string; fullName: string; avatarColor: string }>;
}

interface BitDetailInfo {
  id: string;
  name: string;
  slug: string;
  description: string;
  color: string;
  ownerId?: string;
  ownerName?: string;
  canManage?: boolean;
  members: Array<{
    id: string;
    userId: string;
    fullName: string;
    avatarColor: string;
    role: "coordinator" | "member" | "mentor";
  }>;
}

export default function BitDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const router = useRouter();
  const { me, selectedTermId, refreshMe } = useApp();
  const { showToast } = useToast();

  const [bitInfo, setBitInfo] = useState<BitDetailInfo | null>(null);
  const [subSections, setSubSections] = useState<BitSubSectionTag[]>([]);
  const [tasks, setTasks] = useState<HydratedTask[]>([]);
  const [workload, setWorkload] = useState<{
    scope: "association" | "bits";
    rows: MemberWorkloadRow[];
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [focusedTaskId, setFocusedTaskId] = useState<string | null>(null);

  const [addUserId, setAddUserId] = useState("");
  const [accessDenied, setAccessDenied] = useState<string | null>(null);

  // Secretary-only change Head of Bit state
  const [ownerModalOpen, setOwnerModalOpen] = useState(false);
  const [nextOwnerId, setNextOwnerId] = useState("");
  const [savingOwner, setSavingOwner] = useState(false);

  // Edit Bit metadata (Secretary or Bit Head)
  const [editOpen, setEditOpen] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [savingMeta, setSavingMeta] = useState(false);

  const loadAll = useCallback(async () => {
    if (!slug) return;
    try {
      const bitRes = await fetch(
        `/api/bits/${encodeURIComponent(slug)}`,
        { cache: "no-store" }
      );
      if (bitRes.status === 403) {
        const d = await bitRes.json().catch(() => ({}));
        setAccessDenied(d.error || "دسترسی به جزئیات این بیت محدود به اعضا و مسئولین آن است.");
        setBitInfo(null);
        return;
      }
      if (!bitRes.ok) {
        setBitInfo(null);
        return;
      }
      setAccessDenied(null);
      const bd = await bitRes.json();
      const found = bd.bit as (BitDetailInfo & { canManage?: boolean }) | undefined;
      setBitInfo(found ?? null);

      if (found) {
        setEditTitle(found.name);
        setEditDesc(found.description || "");
        setTasks(
          (bd.tasks ?? []).map((t: Record<string, unknown>) =>
            normalizeLegacyTask(t, selectedTermId || "")
          )
        );
        setSubSections(bd.roles ?? []);
        setWorkload(null);
      }
    } finally {
      setLoading(false);
    }
  }, [slug, selectedTermId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const isSecretary = Boolean(me?.permissions.isSecretary);
  const canManageMembers = Boolean(
    bitInfo &&
      me &&
      (isSecretary ||
        bitInfo.canManage ||
        me.permissions.coordinatedBitIds.includes(bitInfo.id))
  );

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bitInfo || !addUserId) return;
    const res = await fetch(
      `/api/circles/${encodeURIComponent(bitInfo.id)}/members`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: addUserId }),
      }
    );
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      showToast(d.error || "افزودن عضو ناموفق بود.", "error");
      return;
    }
    showToast("عضو به این بیت اضافه شد.", "success");
    setAddUserId("");
    window.dispatchEvent(new Event("bitok:data-changed"));
    await refreshMe();
    await loadAll();
  };

  const handleRemoveMember = async (userId: string) => {
    if (!bitInfo) return;
    const res = await fetch(
      `/api/circles/${encodeURIComponent(bitInfo.id)}/members/${encodeURIComponent(userId)}`,
      { method: "DELETE" }
    );
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      showToast(d.error || "حذف عضو از بیت ناموفق بود.", "error");
      return;
    }
    showToast("عضو از این بیت حذف شد.", "info");
    window.dispatchEvent(new Event("bitok:data-changed"));
    await refreshMe();
    await loadAll();
  };

  const handleChangeBitHead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bitInfo || !nextOwnerId) return;
    if (nextOwnerId === bitInfo.ownerId) {
      showToast("لطفاً فرد دیگری را به‌عنوان هد بیت انتخاب کنید.", "error");
      return;
    }
    setSavingOwner(true);
    try {
      const res = await fetch(
        `/api/circles/${encodeURIComponent(bitInfo.id)}/owner`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ nextOwnerId }),
        }
      );
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(d.error || "تغییر هد بیت ناموفق بود.", "error");
        return;
      }
      showToast(`هد بیت «${bitInfo.name}» با موفقیت تغییر کرد.`, "success");
      setOwnerModalOpen(false);
      window.dispatchEvent(new Event("bitok:data-changed"));
      await refreshMe();
      await loadAll();
    } finally {
      setSavingOwner(false);
    }
  };

  const handleSaveBitMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bitInfo || !editTitle.trim()) return;
    setSavingMeta(true);
    try {
      const res = await fetch(
        `/api/circles/${encodeURIComponent(bitInfo.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: editTitle.trim(),
            description: editDesc.trim(),
          }),
        }
      );
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(d.error || "ویرایش مشخصات بیت ناموفق بود.", "error");
        return;
      }
      showToast("مشخصات بیت به‌روزرسانی شد.", "success");
      setEditOpen(false);
      window.dispatchEvent(new Event("bitok:data-changed"));
      await refreshMe();
      await loadAll();
    } finally {
      setSavingMeta(false);
    }
  };

  if (loading) return <Skeleton className="h-96 rounded-2xl" />;
  if (accessDenied) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center space-y-3">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--bg-recessed)] text-[var(--ink-muted)]">
          <Lock className="h-5 w-5" />
        </div>
        <h1 className="text-base font-bold text-[var(--ink-primary)]">
          دسترسی محدود به این بیت
        </h1>
        <p className="text-xs text-[var(--ink-muted)] leading-6">{accessDenied}</p>
        <Link href="/bits" className="inline-block pt-2">
          <Button size="sm" variant="outline">
            بازگشت به فهرست بیت‌ها
          </Button>
        </Link>
      </div>
    );
  }
  if (!bitInfo) {
    return (
      <div className="py-16 text-center text-sm text-[var(--ink-muted)]">
        بیت مورد نظر یافت نشد.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/bits"
            className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2 hover:bg-[var(--bg-recessed)]"
          >
            <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="h-3 w-3 rounded-full"
                style={{ backgroundColor: bitInfo.color }}
              />
              <h1 className="text-xl font-bold text-[var(--ink-primary)]">
                {bitInfo.name}
              </h1>
              {bitInfo.ownerName && (
                <Badge className="bg-[var(--bg-recessed)] text-[var(--ink-primary)] border-[var(--border-hairline)]">
                  هد بیت: {bitInfo.ownerName}
                </Badge>
              )}
            </div>
            <p className="text-xs text-[var(--ink-muted)] mt-0.5">
              {bitInfo.description}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isSecretary && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setNextOwnerId(bitInfo.ownerId ?? "");
                setOwnerModalOpen(true);
              }}
            >
              <UserCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>تغییر هد بیت</span>
            </Button>
          )}
          {canManageMembers && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setEditOpen((v) => !v)}
            >
              <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>ویرایش مشخصات</span>
            </Button>
          )}
        </div>
      </div>

      {editOpen && canManageMembers && (
        <form
          onSubmit={handleSaveBitMeta}
          className="rounded-2xl border border-[var(--accent)]/40 bg-[var(--bg-surface)] p-4 space-y-3"
        >
          <div className="text-xs font-bold text-[var(--ink-primary)]">
            ویرایش عنوان و توضیح بیت
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-[var(--ink-muted)] mb-1">
                نام بیت
              </label>
              <input
                required
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs outline-none focus:border-[var(--accent)]"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[var(--ink-muted)] mb-1">
                توضیح مسئولیت بیت
              </label>
              <input
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs outline-none focus:border-[var(--accent)]"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setEditOpen(false)}
            >
              انصراف
            </Button>
            <Button
              type="submit"
              size="sm"
              loading={savingMeta}
              disabled={!editTitle.trim()}
            >
              ذخیره تغییرات
            </Button>
          </div>
        </form>
      )}

      {/* Bit Team Roster */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-bold text-[var(--ink-primary)]">
            اعضا و نقش‌ها در {bitInfo.name}
          </h2>
          {canManageMembers && (
            <form onSubmit={handleAddMember} className="flex flex-wrap items-center gap-2">
              <select
                value={addUserId}
                onChange={(e) => setAddUserId(e.target.value)}
                className="h-8 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs"
              >
                <option value="">انتخاب عضو انجمن...</option>
                {(me?.members ?? [])
                  .filter((m) => !bitInfo.members.some((bm) => bm.userId === m.id))
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.fullName}
                    </option>
                  ))}
              </select>
              <Button type="submit" size="sm" disabled={!addUserId}>
                <UserPlus className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>افزودن به بیت</span>
              </Button>
            </form>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          {bitInfo.members.map((m) => (
            <div
              key={m.id}
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
            >
              <span
                className="flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold text-white"
                style={{ backgroundColor: m.avatarColor }}
              >
                {m.fullName.slice(0, 1)}
              </span>
              <span className="font-semibold">{m.fullName}</span>
              <Badge className="bg-[var(--bg-recessed)] border-[var(--border-hairline)] text-[var(--ink-muted)]">
                {m.userId === bitInfo.ownerId ? "هد بیت" : "عضو بیت"}
              </Badge>
              {canManageMembers && m.userId !== bitInfo.ownerId && (
                <button
                  type="button"
                  onClick={() => void handleRemoveMember(m.userId)}
                  className="text-[var(--ink-subtle)] hover:text-rose-600 cursor-pointer"
                  title="حذف عضو از بیت"
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Sub-sections, Mentors & Teams */}
      {subSections.length > 0 && (
        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[var(--ink-primary)]">
              زیربخش‌ها، منتورها و تیم‌های مرتبط
            </h2>
            <Link
              href="/tags"
              className="text-xs font-semibold text-[var(--accent)] hover:underline"
            >
              مدیریت زیربخش‌ها ←
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {subSections.map((ss) => (
              <div
                key={ss.id}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <Link
                    href={`/events/${ss.id}`}
                    className="inline-flex items-center gap-2 text-xs font-bold text-[var(--ink-primary)] hover:text-[var(--accent)]"
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: ss.color }}
                    />
                    <span>{ss.name}</span>
                  </Link>
                  <Link
                    href={`/tasks?tagId=${ss.id}`}
                    className="text-[11px] text-[var(--ink-muted)] hover:text-[var(--accent)]"
                  >
                    مشاهده تسک‌ها
                  </Link>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="text-[var(--ink-muted)]">منتورها:</span>
                  {ss.mentors && ss.mentors.length > 0 ? (
                    ss.mentors.map((m) => (
                      <span
                        key={m.id}
                        className="rounded-full bg-[var(--bg-recessed)] px-2 py-0.5 text-[10px] font-medium"
                      >
                        {m.fullName}
                      </span>
                    ))
                  ) : (
                    <span className="text-[var(--ink-subtle)]">تعیین نشده</span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="text-[var(--ink-muted)]">اعضای تیم:</span>
                  {ss.teamMembers && ss.teamMembers.length > 0 ? (
                    ss.teamMembers.map((tm) => (
                      <span
                        key={tm.id}
                        className="rounded-full border border-[var(--border-hairline)] px-2 py-0.5 text-[10px]"
                      >
                        {tm.fullName}
                      </span>
                    ))
                  ) : (
                    <span className="text-[var(--ink-subtle)]">بدون عضو ثابت</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Coordinator / Secretary Only Workload for this Bit */}
      {workload && (
        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
          <h2 className="text-sm font-bold text-[var(--ink-primary)] mb-3">
            بار کاری اعضای {bitInfo.name}
          </h2>
          <WorkloadChart
            rows={workload.rows}
            scope={workload.scope}
            onDrilldown={() => router.push(`/tasks?bitId=${bitInfo.id}`)}
          />
        </section>
      )}

      {/* Bit Tasks */}
      <section className="space-y-3">
        <h2 className="text-sm font-bold text-[var(--ink-primary)]">
          تسک‌های {bitInfo.name}
        </h2>
        <TaskTable
          tasks={tasks}
          onSelectTask={(id) => setFocusedTaskId(id)}
          onToggleComplete={async (t) => {
            const res = await fetch(`/api/tasks/${encodeURIComponent(t.id)}/complete`, {
              method: "POST",
            });
            if (!res.ok) {
              const d = await res.json().catch(() => ({}));
              showToast(d.error || "تغییر وضعیت ناموفق بود.", "error");
              return;
            }
            loadAll();
          }}
          onInlineAssign={async (taskId, assigneeId) => {
            const res = await fetch(`/api/tasks/${encodeURIComponent(taskId)}/assign`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ assigneeId }),
            });
            if (!res.ok) {
              const d = await res.json().catch(() => ({}));
              showToast(d.error || "تغییر مسئول ناموفق بود.", "error");
              return;
            }
            loadAll();
          }}
        />
      </section>

      <TaskDetailDrawer
        taskId={focusedTaskId}
        v2Mode
        onClose={() => setFocusedTaskId(null)}
        onChanged={loadAll}
        onSelectTask={(id) => setFocusedTaskId(id)}
      />

      <Modal
        open={ownerModalOpen}
        onClose={() => setOwnerModalOpen(false)}
        title={`تغییر هد بیت ${bitInfo.name}`}
      >
        <form onSubmit={handleChangeBitHead} className="space-y-4">
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recessed)]/60 px-3.5 py-2.5 text-xs text-[var(--ink-muted)]">
            هد بیت فعلی:{" "}
            <strong className="text-[var(--ink-primary)]">
              {bitInfo.ownerName || "تعیین‌نشده"}
            </strong>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--ink-primary)] mb-1.5">
              هد بیت جدید (انتخاب از اعضای انجمن)
            </label>
            <select
              required
              value={nextOwnerId}
              onChange={(e) => setNextOwnerId(e.target.value)}
              className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs outline-none focus:border-[var(--accent)]"
            >
              <option value="">انتخاب فرد...</option>
              {(me?.members ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.fullName}
                  {m.id === bitInfo.ownerId ? " (هد فعلی)" : ""}
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-[11px] text-[var(--ink-muted)]">
              مطابق ساختار دسترسی، تعیین و تغییر هد بیت منحصراً در اختیار دبیر انجمن است.
            </p>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setOwnerModalOpen(false)}
            >
              انصراف
            </Button>
            <Button
              type="submit"
              loading={savingOwner}
              disabled={!nextOwnerId || nextOwnerId === bitInfo.ownerId}
            >
              ثبت هد بیت جدید
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
