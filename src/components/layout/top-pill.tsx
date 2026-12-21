"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import {
  Compass,
  Home,
  KeyRound,
  LogOut,
  Moon,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
} from "lucide-react";
import { useApp } from "@/components/providers/app-context";
import { useTheme } from "@/components/providers/theme-provider";
import { formatJalali, toPersianDigits } from "@/lib/jalali";
import { NotificationPopover } from "./notification-popover";

export function TopPill({
  onOpenAskAi,
  onStartTour,
}: {
  onOpenAskAi?: () => void;
  onStartTour?: () => void;
} = {}) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    me,
    selectedTermId,
    setSelectedTermId,
    switchAssociation,
  } = useApp();
  const { theme, toggleTheme } = useTheme();
  const [profileOpen, setProfileOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!profileOpen) return;
    function closeOutside(event: PointerEvent) {
      if (event.target instanceof Node && !panelRef.current?.contains(event.target)) setProfileOpen(false);
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setProfileOpen(false);
    }
    document.addEventListener("pointerdown", closeOutside, true);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside, true);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [profileOpen]);
  const [clockText, setClockText] = useState("");

  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      const dateStr = formatJalali(now, "long");
      const hh = String(now.getHours()).padStart(2, "0");
      const mm = String(now.getMinutes()).padStart(2, "0");
      setClockText(`${dateStr} · ${toPersianDigits(`${hh}:${mm}`)}`);
    };
    updateClock();
    const timer = setInterval(updateClock, 30000);
    return () => clearInterval(timer);
  }, []);

  const roleSummary = me?.permissions.isSecretary
    ? "دبیر انجمن"
    : (me?.permissions.coordinatedBitIds.length ?? 0) > 0
      ? "هد بیت"
      : (me?.permissions.coordinatedEventIds?.length ?? 0) > 0
        ? "کوردینیتور رویداد"
        : (me?.permissions.mentoredRoleIds?.length ?? 0) > 0 ||
            (me?.permissions.mentorTagIds?.length ?? 0) > 0
          ? "منتور تخصصی"
          : (me?.permissions.memberCircleIds?.filter((id) => id !== me?.association.id).length ?? 0) > 0 ||
              (me?.permissions.memberBitIds.length ?? 0) > 0
            ? "عضو بیت / رویداد"
            : "عضو انجمن";

  const canUseAi = Boolean(
    me?.permissions.canUseAi ??
      (me?.permissions.isSecretary ||
        (me?.permissions.coordinatedBitIds.length ?? 0) > 0 ||
        (me?.permissions.coordinatedEventIds?.length ?? 0) > 0 ||
        (me?.permissions.mentorTagIds?.length ?? 0) > 0)
  );

  const logout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
  };

  return (
    <header className="no-print sticky top-0 z-30 w-full border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/90 backdrop-blur-md">
      <div className="mx-auto max-w-[1380px] flex items-center justify-between gap-4 px-4 sm:px-6 h-14">
        {/* Right (RTL start): Brand + Home + Assoc switcher */}
        <div className="flex items-center gap-2 min-w-0">
          <Link
            href="/"
            className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-[var(--bg-hover)] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
          >
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[var(--ink-primary)] text-[var(--bg-surface)] text-xs font-bold">
              ب
            </span>
            <span className="text-[13px] font-bold text-[var(--ink-primary)] hidden sm:inline">
              {me?.association.name ?? "بیتوک"}
            </span>
          </Link>

          <span className="h-4 w-px bg-[var(--border-hairline)]" />

          <Link
            href="/"
            title="خانه"
            aria-label="خانه"
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
              pathname === "/"
                ? "bg-[var(--bg-recessed)] text-[var(--ink-primary)] font-semibold"
                : "text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
            }`}
          >
            <Home className="h-4 w-4" strokeWidth={1.75} />
            <span className="hidden sm:inline">خانه</span>
          </Link>

          {me && me.associations.length > 1 && (
            <select
              aria-label="تغییر انجمن"
              value={me.association.id}
              onChange={(e) => switchAssociation(e.target.value)}
              className="h-8 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 text-xs font-medium text-[var(--ink-primary)] outline-none cursor-pointer hidden md:block"
            >
              {me.associations.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Center: Date/Time + Quiet AI Status + Term + Notifications */}
        <div className="flex items-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 h-9">
          <span className="text-xs font-medium text-[var(--ink-muted)] tabular-nums whitespace-nowrap">
            {clockText || "امروز"}
          </span>

          {me && canUseAi && (
            <>
              <span className="h-3.5 w-px bg-[var(--border-hairline)] hidden sm:block" />
              <Link
                href={me.permissions.isSecretary ? "/settings#ai-settings" : "/settings"}
                title={
                  me.aiStatus.connected
                    ? `کلید API هوش مصنوعی متصل است (${me.aiStatus.provider === "gemini" ? "Gemini" : "OpenAI"})`
                    : "کلید API هوش مصنوعی متصل نیست — برای تنظیم کلیک کنید"
                }
                className="hidden sm:inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-medium text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] transition-colors"
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    me.aiStatus.connected ? "bg-emerald-600 dark:bg-emerald-400" : "bg-[var(--ink-subtle)]"
                  }`}
                />
                {me.aiStatus.connected ? (
                  <Sparkles className="h-3 w-3" strokeWidth={1.75} />
                ) : (
                  <KeyRound className="h-3 w-3" strokeWidth={1.75} />
                )}
                <span>{me.aiStatus.connected ? "AI متصل" : "AI غیرمتصل"}</span>
              </Link>
            </>
          )}

          {me && onOpenAskAi && (
            <>
              <span className="h-3.5 w-px bg-[var(--border-hairline)] hidden sm:block" />
              <button
                type="button"
                data-tour="top-ask-ai"
                onClick={onOpenAskAi}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-primary)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors cursor-pointer"
              >
                <Sparkles className="h-3 w-3 text-[var(--accent)]" strokeWidth={1.75} />
                <span>از AI بپرس</span>
              </button>
            </>
          )}

          {me && me.terms.length > 0 && (
            <>
              <span className="h-3.5 w-px bg-[var(--border-hairline)] hidden md:block" />
              <select
                aria-label="دوره فعال"
                value={selectedTermId ?? ""}
                onChange={(e) => setSelectedTermId(e.target.value)}
                className="hidden md:block whitespace-nowrap shrink-0 bg-transparent text-xs font-medium text-[var(--ink-muted)] hover:text-[var(--ink-primary)] outline-none cursor-pointer pl-1"
              >
                {me.terms.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </>
          )}

          <span className="h-3.5 w-px bg-[var(--border-hairline)]" />

          <NotificationPopover key={me?.user.id} />
        </div>

        {/* Left (RTL end): User Avatar Menu */}
        <div ref={panelRef} className="relative flex items-center gap-2">
          {me && (
            <button
              type="button"
              data-tour="top-profile"
              onClick={() => setProfileOpen((o) => !o)}
              aria-label="حساب کاربری"
              className="flex items-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 h-9 hover:bg-[var(--bg-hover)] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
            >
              <span
                className="flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold text-white"
                style={{ backgroundColor: me.user.avatarColor }}
              >
                {me.user.fullName.slice(0, 1)}
              </span>
              <span className="hidden sm:inline text-xs font-medium text-[var(--ink-primary)]">
                {me.user.fullName}
              </span>
            </button>
          )}

          <AnimatePresence>
            {profileOpen && me && (
              <>
                <motion.div
                  initial={{ opacity: 0, y: 6, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.97 }}
                  transition={{ duration: 0.14 }}
                  className="absolute left-0 top-full z-50 mt-2 w-72 max-w-[calc(100vw-3rem)] max-h-[75dvh] overflow-y-auto rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-elevated)] space-y-3"
                >
                  <div className="flex items-center gap-2.5 border-b border-[var(--border-hairline)] pb-2.5">
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                      style={{ backgroundColor: me.user.avatarColor }}
                    >
                      {me.user.fullName.slice(0, 1)}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[var(--ink-primary)] truncate">
                        {me.user.fullName}
                      </div>
                      <div className="flex items-center gap-1 text-[11px] text-[var(--accent)]">
                        <ShieldCheck className="h-3 w-3" strokeWidth={1.75} />
                        <span>{roleSummary}</span>
                      </div>
                    </div>
                  </div>

                  {me.terms.length>0 && <label className="block text-xs md:hidden">دوره انجمن
                    <select aria-label="انتخاب دوره انجمن" value={selectedTermId??""}
                      onChange={e=>{setSelectedTermId(e.target.value);setProfileOpen(false)}}
                      className="mt-1 h-9 w-full rounded-lg bg-[var(--bg-canvas)] px-2">
                      {me.terms.map(t=><option key={t.id} value={t.id}>{t.name}{t.isActive?"":" (بسته)"}</option>)}
                    </select></label>}

                  <div className="space-y-1 pt-1">
                    <button
                      type="button"
                      onClick={toggleTheme}
                      className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs text-[var(--ink-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                    >
                      <span>{theme === "dark" ? "تغییر به تم روشن" : "تغییر به تم تاریک"}</span>
                      {theme === "dark" ? (
                        <Sun className="h-4 w-4 text-amber-400" strokeWidth={1.75} />
                      ) : (
                        <Moon className="h-4 w-4 text-[var(--ink-muted)]" strokeWidth={1.75} />
                      )}
                    </button>

                    {onStartTour && (
                      <button
                        type="button"
                        onClick={() => {
                          setProfileOpen(false);
                          onStartTour();
                        }}
                        className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs text-[var(--ink-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                      >
                        <span>راهنمای آشنایی با سایت</span>
                        <Compass className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.75} />
                      </button>
                    )}

                    <Link
                      href="/settings"
                      onClick={() => setProfileOpen(false)}
                      className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs text-[var(--ink-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                    >
                      <span>تنظیمات، کلید AI و دعوت‌نامه</span>
                      <Settings className="h-4 w-4 text-[var(--ink-muted)]" strokeWidth={1.75} />
                    </Link>

                    <button
                      type="button"
                      onClick={logout}
                      className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                    >
                      <span>خروج از حساب</span>
                      <LogOut className="h-4 w-4" strokeWidth={1.75} />
                    </button>
                  </div>
                </motion.div>
              </>
            )}
          </AnimatePresence>
        </div>
      </div>
    </header>
  );
}
