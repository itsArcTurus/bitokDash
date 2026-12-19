"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Building2, CalendarClock, Copy, Info, KeyRound, Link2, Plus, Sparkles, Users } from "lucide-react";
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

  // Current Association info editor state
  const [editAssocName, setEditAssocName] = useState("");
  const [editAssocDesc, setEditAssocDesc] = useState("");
  const [savingAssocInfo, setSavingAssocInfo] = useState(false);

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

  // Secretary-only AI API Key state
  const [aiProvider, setAiProvider] = useState<"gemini" | "openai">("gemini");
  const [aiApiKey, setAiApiKey] = useState("");
  const [aiBaseUrl, setAiBaseUrl] = useState("");
  const [aiModel, setAiModel] = useState("");
  const [aiMaskedKey, setAiMaskedKey] = useState("");
  const [aiHasKey, setAiHasKey] = useState(false);
  const [aiSaving, setAiSaving] = useState(false);
  const [aiTesting, setAiTesting] = useState(false);
  const [aiTestMsg, setAiTestMsg] = useState<string | null>(null);

  const loadInvites = useCallback(async () => {
    if (!me?.permissions.canManageInvites) return;
    const res = await fetch("/api/invites", { cache: "no-store" });
    if (res.ok) {
      const d = await res.json();
      setInvites(d.invites ?? []);
    }
  }, [me?.permissions.canManageInvites]);

  const loadAiSettings = useCallback(async () => {
    if (!me?.permissions.isSecretary) return;
    const res = await fetch("/api/settings/ai", { cache: "no-store" });
    if (res.ok) {
      const d = await res.json();
      setAiProvider(d.provider === "openai" ? "openai" : "gemini");
      setAiBaseUrl(d.baseUrl || "");
      setAiModel(d.model || "");
      setAiMaskedKey(d.maskedKey || "");
      setAiHasKey(Boolean(d.hasDbKey || d.hasEnvKey));
    }
  }, [me?.permissions.isSecretary]);

  useEffect(() => {
    loadInvites();
    loadAiSettings();
  }, [loadInvites, loadAiSettings]);

  useEffect(() => {
    if (me?.association) {
      setEditAssocName(me.association.name);
      setEditAssocDesc(me.association.description || "");
    }
  }, [me?.association]);

  const saveAssociationInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!me?.association.id || !editAssocName.trim()) return;
    setSavingAssocInfo(true);
    try {
      const res = await fetch(`/api/associations/${me.association.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editAssocName.trim(),
          description: editAssocDesc.trim(),
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        showToast(d.error || "ذخیره اطلاعات انجمن ناموفق بود.", "error");
        return;
      }
      showToast("اطلاعات انجمن با موفقیت به‌روزرسانی شد.", "success");
      await refreshMe();
    } finally {
      setSavingAssocInfo(false);
    }
  };

  const saveAiSettings = async (e: React.FormEvent, clearKey = false) => {
    e.preventDefault();
    setAiSaving(true);
    try {
      const res = await fetch("/api/settings/ai", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: aiProvider,
          apiKey: clearKey ? undefined : aiApiKey.trim() || undefined,
          clearKey,
          baseUrl: aiBaseUrl.trim(),
          model: aiModel.trim(),
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        showToast(d.error || "ذخیره تنظیمات AI ناموفق بود.", "error");
        return;
      }
      setAiApiKey("");
      setAiMaskedKey(d.maskedKey || "");
      setAiHasKey(Boolean(d.hasDbKey));
      showToast(
        clearKey ? "کلید API پاک شد." : "تنظیمات هوش مصنوعی با موفقیت ذخیره شد.",
        "success"
      );
      await Promise.all([loadAiSettings(), refreshMe()]);
    } finally {
      setAiSaving(false);
    }
  };

  const testAiConnection = async () => {
    setAiTesting(true);
    setAiTestMsg(null);
    try {
      const res = await fetch("/api/settings/ai/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: aiProvider,
          apiKey: aiApiKey.trim() || undefined,
          baseUrl: aiBaseUrl.trim(),
          model: aiModel.trim(),
        }),
      });
      const d = await res.json();
      setAiTestMsg(d.message || "بررسی انجام شد.");
      showToast(d.message || "تست انجام شد.", d.ok ? "success" : "error");
    } finally {
      setAiTesting(false);
    }
  };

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
    <div className="space-y-6 max-w-4xl mx-auto">
      <div>
        <h1 className="text-xl font-bold text-[var(--ink-primary)]">
          تنظیمات، دوره‌ها، انجمن‌ها و لینک دعوت
        </h1>
        <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
          مدیریت حساب کاربری، ساخت فضای انجمن مستقل جدید و حفظ سوابق در تغییر دوره‌ها
        </p>
      </div>

      {/* Association Info (View for all, Editable by Secretary) */}
      {me && (
        <section
          id="association-info"
          className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Info className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.75} />
              <h2 className="text-sm font-bold">اطلاعات انجمن</h2>
            </div>
            <Link href="/members">
              <Button size="sm" variant="outline">
                <Users className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>لیست اعضای انجمن ({toPersianDigits(me.members.length)})</span>
              </Button>
            </Link>
          </div>

          <div className="grid grid-cols-3 gap-2 rounded-xl bg-[var(--bg-recessed)] p-3 text-center text-xs tabular-nums">
            <div>
              <div className="text-base font-bold text-[var(--ink-primary)]">
                {toPersianDigits(me.members.length)}
              </div>
              <div className="text-[11px] text-[var(--ink-muted)]">عضو فعال</div>
            </div>
            <div>
              <div className="text-base font-bold text-[var(--ink-primary)]">
                {toPersianDigits(me.bits.length)}
              </div>
              <div className="text-[11px] text-[var(--ink-muted)]">بیت تخصصی</div>
            </div>
            <div>
              <div className="text-base font-bold text-[var(--ink-primary)]">
                {toPersianDigits(me.terms.length)}
              </div>
              <div className="text-[11px] text-[var(--ink-muted)]">دوره ثبت‌شده</div>
            </div>
          </div>

          {me.permissions.isSecretary ? (
            <form onSubmit={saveAssociationInfo} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">نام انجمن</label>
                  <input
                    required
                    minLength={2}
                    value={editAssocName}
                    onChange={(e) => setEditAssocName(e.target.value)}
                    className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-sm outline-none focus:border-[var(--accent)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">شناسه یکتا (Slug)</label>
                  <input
                    disabled
                    dir="ltr"
                    value={me.association.slug}
                    className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-recessed)] px-3 text-xs text-[var(--ink-muted)] font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">توضیحات انجمن</label>
                <textarea
                  rows={2}
                  value={editAssocDesc}
                  onChange={(e) => setEditAssocDesc(e.target.value)}
                  placeholder="توضیح کوتاهی درباره مأموریت و فعالیت‌های انجمن..."
                  className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5 text-xs outline-none focus:border-[var(--accent)] resize-none"
                />
              </div>
              <Button type="submit" loading={savingAssocInfo}>
                ذخیره اطلاعات انجمن
              </Button>
            </form>
          ) : (
            <div className="space-y-1.5 text-xs">
              <div className="font-bold text-[var(--ink-primary)] text-sm">
                {me.association.name}
              </div>
              <p className="text-[var(--ink-muted)] leading-6">
                {me.association.description || "توضیحی برای این انجمن ثبت نشده است."}
              </p>
            </div>
          )}
        </section>
      )}

      {/* Secretary-only AI API Key Settings */}
      {me?.permissions.isSecretary && (
        <section
          id="ai-settings"
          className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.75} />
              <h2 className="text-sm font-bold">
                تنظیمات هوش مصنوعی و کلید API (مخصوص دبیر انجمن)
              </h2>
            </div>
            <Badge
              className={
                aiHasKey
                  ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/30"
                  : "bg-amber-500/10 text-amber-500 border-amber-500/30"
              }
            >
              {aiHasKey ? `متصل (${aiMaskedKey || "از سرور"})` : "حالت آفلاین فارسی"}
            </Badge>
          </div>

          <p className="text-xs leading-6 text-[var(--ink-muted)]">
            کلید رایگان Google Gemini (از{" "}
            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noreferrer"
              className="text-[var(--accent)] hover:underline"
            >
              aistudio.google.com/apikey
            </a>
            ) یا یک سرویس رایگان سازگار با OpenAI مثل Groq / OpenRouter را اینجا وارد کنید. درخواست‌ها از سمت سرور Vercel ارسال می‌شوند تا اعضای داخل ایران بدون فیلترشکن از قابلیت «تبدیل هدف به تسک» استفاده کنند.
          </p>

          <form onSubmit={(e) => saveAiSettings(e, false)} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">ارائه‌دهنده (Provider)</label>
                <select
                  value={aiProvider}
                  onChange={(e) => setAiProvider(e.target.value as "gemini" | "openai")}
                  className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs"
                >
                  <option value="gemini">Google Gemini (رایگان — پیشنهادی)</option>
                  <option value="openai">سرویس سازگار با OpenAI (Groq / OpenRouter)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  کلید API {aiMaskedKey ? `(فعلی: ${aiMaskedKey})` : ""}
                </label>
                <input
                  type="password"
                  dir="ltr"
                  value={aiApiKey}
                  onChange={(e) => setAiApiKey(e.target.value)}
                  placeholder={aiMaskedKey ? "برای تغییر، کلید جدید را وارد کنید" : "AIzaSy... یا gsk_..."}
                  className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {aiProvider === "openai" && (
                <div>
                  <label className="block text-xs font-medium mb-1">Base URL</label>
                  <input
                    dir="ltr"
                    value={aiBaseUrl}
                    onChange={(e) => setAiBaseUrl(e.target.value)}
                    placeholder="https://api.groq.com/openai/v1"
                    className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-medium mb-1">نام مدل (اختیاری)</label>
                <input
                  dir="ltr"
                  value={aiModel}
                  onChange={(e) => setAiModel(e.target.value)}
                  placeholder={
                    aiProvider === "gemini" ? "gemini-2.5-flash" : "llama-3.3-70b-versatile"
                  }
                  className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs"
                />
              </div>
            </div>

            {aiTestMsg && (
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recessed)] px-3.5 py-2.5 text-xs text-[var(--ink-primary)]">
                {aiTestMsg}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button type="submit" loading={aiSaving}>
                ذخیره کلید و تنظیمات
              </Button>
              <Button
                type="button"
                variant="outline"
                loading={aiTesting}
                onClick={testAiConnection}
              >
                تست اتصال
              </Button>
              {aiMaskedKey && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={(e) => saveAiSettings(e, true)}
                >
                  حذف کلید ذخیره‌شده
                </Button>
              )}
            </div>
          </form>
        </section>
      )}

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
