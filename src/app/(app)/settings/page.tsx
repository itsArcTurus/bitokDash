"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Building2, CalendarClock, Copy, KeyRound, Link2, Plus } from "lucide-react";
import { useApp } from "@/components/providers/app-context";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/toast";
import { formatJalali, toPersianDigits } from "@/lib/jalali";

interface InviteRow {
  id: string;
  token: string;
  label: string;
  usedCount: number;
  maxUses: number | null;
  expiresAt: string | null;
}

export default function SettingsPage() {
  const { me, refreshMe, switchAssociation } = useApp();
  const { showToast } = useToast();

  // Password state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");

  // New Association state
  const [assocName, setAssocName] = useState("");
  const [assocTerm, setAssocTerm] = useState("پاییز ۱۴۰۵");

  // New Term state
  const [termName, setTermName] = useState("");
  const [carryOver, setCarryOver] = useState(true);

  // Invites state
  const [invites, setInvites] = useState<InviteRow[]>([]);
  const [inviteLabel, setInviteLabel] = useState("دعوت عضو جدید");
  const [inviteBitId, setInviteBitId] = useState("");
  const [inviteBitRole, setInviteBitRole] = useState("member");
  const [inviteMaxUses, setInviteMaxUses] = useState("20");

  const loadInvites = useCallback(async () => {
    if (!me?.permissions.canManageInvites) return;
    const res = await fetch("/api/invites", { cache: "no-store" });
    if (res.ok) {
      const d = await res.json();
      setInvites(d.invites ?? []);
    }
  }, [me?.permissions.canManageInvites]);

  useEffect(() => {
    loadInvites();
  }, [loadInvites]);

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/auth/password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    const d = await res.json();
    if (!res.ok) {
      showToast(d.error || "تغییر رمز ناموفق بود.", "error");
      return;
    }
    showToast("رمز عبور با موفقیت تغییر کرد.", "success");
    setCurrentPassword("");
    setNewPassword("");
  };

  const createAssociation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assocName.trim()) return;
    const res = await fetch("/api/associations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: assocName.trim(),
        initialTermName: assocTerm.trim() || "دوره اول",
      }),
    });
    if (res.ok) {
      showToast("انجمن جدید ساخته شد و به آن منتقل شدید.", "success");
      setAssocName("");
      await refreshMe();
    }
  };

  const createTerm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!termName.trim()) return;
    const res = await fetch("/api/terms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: termName.trim(),
        carryOverOpenTasks: carryOver,
      }),
    });
    const d = await res.json();
    if (res.ok) {
      showToast(
        `دوره «${d.name}» شروع شد (${toPersianDigits(d.carriedCount)} تسک باز منتقل شد).`,
        "success"
      );
      setTermName("");
      await refreshMe();
    } else {
      showToast(d.error || "خطا در ساخت دوره.", "error");
    }
  };

  const toggleTermActive = async (termId: string, isActive: boolean) => {
    const res = await fetch(`/api/terms/${termId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive }),
    });
    if (res.ok) {
      showToast(isActive ? "دوره بازگشایی شد." : "دوره آرشیو شد.", "info");
      await refreshMe();
    }
  };

  const createInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/invites", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        label: inviteLabel.trim(),
        bitId: inviteBitId || null,
        bitRole: inviteBitId ? inviteBitRole : null,
        maxUses: inviteMaxUses ? Number(inviteMaxUses) : null,
        expiresInDays: 60,
      }),
    });
    if (res.ok) {
      showToast("لینک دعوت ساخته شد.", "success");
      loadInvites();
    }
  };

  const copyInviteUrl = (token: string) => {
    const url = `${window.location.origin}/invite/${token}`;
    navigator.clipboard.writeText(url);
    showToast("لینک دعوت در حافظه کپی شد.", "success");
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-xl font-bold text-[var(--ink-primary)]">
          تنظیمات، دوره‌ها، انجمن‌ها و لینک دعوت
        </h1>
        <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
          مدیریت حساب کاربری، ساخت فضای انجمن مستقل جدید و حفظ سوابق در تغییر دوره‌ها
        </p>
      </div>

      {/* Password & Profile */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.75} />
          <h2 className="text-sm font-bold">پروفایل و شخصی‌سازی رمز عبور</h2>
        </div>
        <form onSubmit={changePassword} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div>
            <label className="block text-xs font-medium mb-1">رمز عبور فعلی</label>
            <input
              required
              type="password"
              dir="ltr"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">رمز عبور جدید</label>
            <input
              required
              type="password"
              minLength={6}
              dir="ltr"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-sm"
            />
          </div>
          <Button type="submit">به‌روزرسانی رمز عبور</Button>
        </form>
      </section>

      {/* Multi-Association */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Building2 className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.75} />
          <h2 className="text-sm font-bold">انجمن‌های من (ساختار چندانجمنی)</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          {me?.associations.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => switchAssociation(a.id)}
              className={`rounded-xl border px-3.5 py-2 text-xs font-semibold cursor-pointer transition-colors ${
                a.id === me.association.id
                  ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-primary)] hover:border-[var(--accent)]"
              }`}
            >
              {a.name} ({a.role === "secretary" ? "دبیر" : "عضو"})
            </button>
          ))}
        </div>

        <form onSubmit={createAssociation} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end pt-2 border-t border-[var(--border-hairline)]">
          <div>
            <label className="block text-xs font-medium mb-1">نام انجمن مستقل جدید</label>
            <input
              value={assocName}
              onChange={(e) => setAssocName(e.target.value)}
              placeholder="مثلاً: انجمن رباتیک"
              className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">نام دوره اول</label>
            <input
              value={assocTerm}
              onChange={(e) => setAssocTerm(e.target.value)}
              className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-sm"
            />
          </div>
          <Button type="submit" variant="secondary">
            <Plus className="h-4 w-4" strokeWidth={1.75} />
            <span>ساخت فضای انجمن جدید</span>
          </Button>
        </form>
      </section>

      {/* Terms Management (Secretary only) */}
      {me?.permissions.canManageTerms && (
        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.75} />
            <h2 className="text-sm font-bold">مدیریت دوره‌ها و ماندگاری سوابق</h2>
          </div>

          <div className="space-y-2">
            {me.terms.map((t) => (
              <div
                key={t.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs"
              >
                <div className="flex items-center gap-2">
                  <span className="font-semibold">{t.name}</span>
                  <Badge
                    className={
                      t.isActive
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300"
                        : "bg-stone-100 text-stone-600 border-stone-200"
                    }
                  >
                    {t.isActive ? "دوره فعال" : "بسته‌شده (فقط خواندنی)"}
                  </Badge>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => toggleTermActive(t.id, !t.isActive)}
                >
                  {t.isActive ? "بستن دوره" : "بازگشایی"}
                </Button>
              </div>
            ))}
          </div>

          <form onSubmit={createTerm} className="space-y-3 pt-2 border-t border-[var(--border-hairline)]">
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex-1 min-w-[200px]">
                <label className="block text-xs font-medium mb-1">شروع دوره جدید</label>
                <input
                  value={termName}
                  onChange={(e) => setTermName(e.target.value)}
                  placeholder="مثلاً: زمستان ۱۴۰۵"
                  className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-sm"
                />
              </div>
              <Button type="submit">شروع دوره جدید</Button>
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-[var(--ink-muted)] cursor-pointer">
              <input
                type="checkbox"
                checked={carryOver}
                onChange={(e) => setCarryOver(e.target.checked)}
              />
              <span>انتقال خودکار تسک‌های باز دوره فعلی به دوره جدید</span>
            </label>
          </form>
        </section>
      )}

      {/* Invite Links (Secretary only) */}
      {me?.permissions.canManageInvites && (
        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Link2 className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.75} />
            <h2 className="text-sm font-bold">لینک‌های دعوت اعضا</h2>
          </div>

          <form onSubmit={createInvite} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end">
            <div>
              <label className="block text-xs font-medium mb-1">عنوان دعوت‌نامه</label>
              <input
                required
                value={inviteLabel}
                onChange={(e) => setInviteLabel(e.target.value)}
                className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">بیت پیش‌فرض (اختیاری)</label>
              <select
                value={inviteBitId}
                onChange={(e) => setInviteBitId(e.target.value)}
                className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs"
              >
                <option value="">فقط عضو انجمن (پایه)</option>
                {me.bits.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">نقش در بیت / سقف مصرف</label>
              <div className="flex gap-1.5">
                {inviteBitId && (
                  <select
                    value={inviteBitRole}
                    onChange={(e) => setInviteBitRole(e.target.value)}
                    className="h-9 flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-xs"
                  >
                    <option value="member">عضو بیت</option>
                    <option value="mentor">منتور</option>
                    <option value="coordinator">کوردینیتور</option>
                  </select>
                )}
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={inviteMaxUses}
                  onChange={(e) => setInviteMaxUses(e.target.value)}
                  placeholder="سقف"
                  className="h-9 w-20 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-xs tabular-nums"
                />
              </div>
            </div>
            <Button type="submit">ساخت لینک دعوت</Button>
          </form>

          <div className="space-y-2">
            {invites.map((inv) => (
              <div
                key={inv.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs"
              >
                <div>
                  <div className="font-semibold">{inv.label}</div>
                  <div className="text-[11px] text-[var(--ink-muted)] tabular-nums mt-0.5">
                    استفاده‌شده: {toPersianDigits(inv.usedCount)}
                    {inv.maxUses ? ` از ${toPersianDigits(inv.maxUses)}` : ""} · انقضا:{" "}
                    {inv.expiresAt ? formatJalali(inv.expiresAt, "short") : "نامحدود"}
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => copyInviteUrl(inv.token)}
                >
                  <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>کپی لینک</span>
                </Button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
