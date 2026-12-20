"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Layers, Lock, Plus, UserCheck, Users } from "lucide-react";
import { useApp } from "@/components/providers/app-context";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { toPersianDigits } from "@/lib/jalali";

interface BitWithStats {
  id: string;
  name: string;
  slug: string;
  description: string;
  color: string;
  ownerId?: string;
  ownerName?: string;
  canAccessDetail?: boolean;
  canManage?: boolean;
  members: Array<{
    id: string;
    userId: string;
    fullName: string;
    avatarColor: string;
    role: "coordinator" | "member" | "mentor";
  }>;
  stats: {
    total: number;
    completed: number;
    active: number;
    blocked: number;
    overdue: number;
    completionRate: number;
  } | null;
}

export default function BitsPage() {
  const { me, selectedTermId, refreshMe } = useApp();
  const { showToast } = useToast();
  const [bits, setBits] = useState<BitWithStats[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [color, setColor] = useState("#254EDB");
  const [newOwnerId, setNewOwnerId] = useState("");
  const [saving, setSaving] = useState(false);

  const [ownerModalBit, setOwnerModalBit] = useState<BitWithStats | null>(null);
  const [nextOwnerId, setNextOwnerId] = useState("");
  const [savingOwner, setSavingOwner] = useState(false);

  const isSecretary = Boolean(me?.permissions.isSecretary);

  const loadBits = useCallback(async () => {
    if (!selectedTermId) return;
    try {
      const res = await fetch(
        `/api/bits?termId=${encodeURIComponent(selectedTermId)}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const d = await res.json();
        setBits(d.bits ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [selectedTermId]);

  useEffect(() => {
    loadBits();
  }, [loadBits]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      const res = await fetch("/api/bits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim(),
          color,
          ownerId: newOwnerId || me?.user.id,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        showToast(d.error || "ساخت بیت ناموفق بود.", "error");
        return;
      }
      showToast("بیت جدید ساخته شد.", "success");
      setName("");
      setDescription("");
      setNewOwnerId("");
      setCreateOpen(false);
      await refreshMe();
      await loadBits();
    } finally {
      setSaving(false);
    }
  };

  const handleChangeBitHead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ownerModalBit || !nextOwnerId) return;
    if (nextOwnerId === ownerModalBit.ownerId) {
      showToast("لطفاً فرد دیگری را به‌عنوان هد بیت جدید انتخاب کنید.", "error");
      return;
    }
    setSavingOwner(true);
    try {
      const res = await fetch(
        `/api/circles/${encodeURIComponent(ownerModalBit.id)}/owner`,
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
      showToast(`هد بیت «${ownerModalBit.name}» با موفقیت تغییر کرد.`, "success");
      setOwnerModalBit(null);
      window.dispatchEvent(new Event("bitok:data-changed"));
      await refreshMe();
      await loadBits();
    } finally {
      setSavingOwner(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[var(--ink-primary)]">
            بیت‌ها (تیم‌های تخصصی)
          </h1>
        </div>

        {me?.permissions.canManageBits && (
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" strokeWidth={1.75} />
            <span>ساخت بیت جدید</span>
          </Button>
        )}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-48 rounded-2xl" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {bits.map((b) => {
            const canEnter = b.canAccessDetail !== false && b.stats !== null;
            const CardInner = (
              <>
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div
                        className="flex h-9 w-9 items-center justify-center rounded-xl text-white shrink-0"
                        style={{ backgroundColor: b.color }}
                      >
                        <Layers className="h-4 w-4" strokeWidth={1.75} />
                      </div>
                      <div>
                        <h2 className="text-sm font-bold text-[var(--ink-primary)] group-hover:text-[var(--accent)] transition-colors">
                          {b.name}
                        </h2>
                        <p className="text-xs text-[var(--ink-muted)] line-clamp-1 mt-0.5">
                          {b.description || "تیم تخصصی انجمن"}
                        </p>
                      </div>
                    </div>
                    {canEnter ? (
                      <ArrowLeft
                        className="h-4 w-4 text-[var(--ink-subtle)] group-hover:text-[var(--accent)] transition-colors shrink-0"
                        strokeWidth={1.75}
                      />
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-recessed)] px-2 py-0.5 text-[10px] text-[var(--ink-muted)] shrink-0">
                        <Lock className="h-3 w-3" />
                        <span>محدود به اعضا</span>
                      </span>
                    )}
                  </div>

                  {canEnter && b.stats ? (
                    <div className="mt-4">
                      <div className="flex items-center justify-between text-xs mb-1.5 tabular-nums">
                        <span className="text-[var(--ink-muted)]">
                          {toPersianDigits(b.stats.completed)} تکمیل ·{" "}
                          {toPersianDigits(b.stats.active)} باز ·{" "}
                          {toPersianDigits(b.stats.overdue)} عقب‌افتاده
                        </span>
                        <span className="font-bold text-[var(--ink-primary)]">
                          {toPersianDigits(b.stats.completionRate)}٪
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-[var(--bg-recessed)] overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${b.stats.completionRate}%`,
                            backgroundColor: b.color,
                          }}
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="mt-4 rounded-xl border border-dashed border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2.5 text-[11px] text-[var(--ink-muted)]">
                      آمار و جزئیات داخلی این بیت فقط برای دبیر، هد بیت و اعضای مرتبط قابل مشاهده است.
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-3 text-xs">
                  <div className="flex items-center gap-1.5 text-[var(--ink-muted)]">
                    <Users className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>
                      {canEnter
                        ? `${toPersianDigits(b.members.length)} عضو`
                        : "دسترسی طبق ماتریس نقش"}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {b.ownerName && (
                      <span className="rounded-full bg-[var(--bg-recessed)] px-2 py-0.5 text-[11px] font-medium text-[var(--ink-primary)]">
                        هد بیت: {b.ownerName}
                      </span>
                    )}
                    {isSecretary && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setOwnerModalBit(b);
                          setNextOwnerId(b.ownerId ?? "");
                        }}
                        className="inline-flex items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent)] hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] transition-colors cursor-pointer"
                      >
                        <UserCheck className="h-3 w-3" strokeWidth={1.75} />
                        <span>تغییر هد بیت</span>
                      </button>
                    )}
                  </div>
                </div>
              </>
            );

            if (!canEnter) {
              return (
                <div
                  key={b.id}
                  className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]/80 p-5 flex flex-col justify-between gap-4 opacity-85"
                >
                  {CardInner}
                </div>
              );
            }

            return (
              <Link
                key={b.id}
                href={`/bits/${b.slug}`}
                className="group rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 hover:border-[var(--accent)] transition-colors flex flex-col justify-between gap-4"
              >
                {CardInner}
              </Link>
            );
          })}
        </div>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="ساخت بیت جدید"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">نام بیت</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="مثلاً: BitAI یا BitDesign"
              className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-sm outline-none focus:border-[var(--accent)]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">توضیح کوتاه</label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="محدوده مسئولیت این بیت"
              className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-sm outline-none focus:border-[var(--accent)]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">هد بیت اولیه</label>
            <select
              value={newOwnerId || me?.user.id || ""}
              onChange={(e) => setNewOwnerId(e.target.value)}
              className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-sm outline-none focus:border-[var(--accent)]"
            >
              {(me?.members ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.fullName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">رنگ اختصاصی</label>
            <div className="flex items-center gap-2">
              {["#254EDB", "#0D9488", "#7C3AED", "#DB2777", "#D97706", "#475569"].map(
                (c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    className={`h-7 w-7 rounded-full cursor-pointer border-2 ${
                      color === c ? "border-[var(--ink-primary)] scale-110" : "border-transparent"
                    }`}
                    style={{ backgroundColor: c }}
                  />
                )
              )}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setCreateOpen(false)}>
              انصراف
            </Button>
            <Button type="submit" loading={saving}>
              ساخت بیت
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(ownerModalBit)}
        onClose={() => setOwnerModalBit(null)}
        title={ownerModalBit ? `تغییر هد بیت ${ownerModalBit.name}` : "تغییر هد بیت"}
      >
        <form onSubmit={handleChangeBitHead} className="space-y-4">
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recessed)]/60 px-3.5 py-2.5 text-xs text-[var(--ink-muted)]">
            هد بیت فعلی:{" "}
            <strong className="text-[var(--ink-primary)]">
              {ownerModalBit?.ownerName || "تعیین‌نشده"}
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
                  {m.id === ownerModalBit?.ownerId ? " (هد فعلی)" : ""}
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-[11px] text-[var(--ink-muted)]">
              مطابق ساختار دسترسی، تعیین و تغییر هد بیت منحصراً در اختیار دبیر انجمن است و دسترسی مدیریتی بیت و رویدادهای آن به هد جدید منتقل می‌شود.
            </p>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setOwnerModalBit(null)}
            >
              انصراف
            </Button>
            <Button
              type="submit"
              loading={savingOwner}
              disabled={!nextOwnerId || nextOwnerId === ownerModalBit?.ownerId}
            >
              ثبت هد بیت جدید
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
