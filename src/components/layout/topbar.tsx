"use client";

import React from "react";
import { useRouter } from "next/navigation";
import {
  LogOut,
  Menu,
  Moon,
  Search,
  Sun,
  UserCog,
} from "lucide-react";
import { useApp } from "@/components/providers/app-context";
import { useTheme } from "@/components/providers/theme-provider";
import { NotificationPopover } from "./notification-popover";

const DEMO_ROLES = [
  { username: "mahdi", label: "مهدی کریمی (دبیر انجمن)" },
  { username: "sara", label: "سارا محمدی (کوردینیتور BitChallenge)" },
  { username: "ali", label: "علی رضایی (عضو بیت · پرفشار)" },
  { username: "hamedi", label: "دکتر حامدی (منتور تخصصی)" },
  { username: "niloofar", label: "نیلوفر راد (عضو انجمن)" },
];

export function Topbar({
  onOpenMobileMenu,
  onOpenCommandPalette,
}: {
  onOpenMobileMenu: () => void;
  onOpenCommandPalette: () => void;
}) {
  const router = useRouter();
  const {
    me,
    selectedTermId,
    setSelectedTermId,
    switchAssociation,
    switchDemoUser,
  } = useApp();
  const { theme, toggleTheme } = useTheme();

  const logout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
  };

  return (
    <header className="no-print sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]/95 backdrop-blur-sm px-4 lg:px-6">
      <div className="flex items-center gap-2 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="منو"
          className="lg:hidden flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-hairline)] text-[var(--ink-primary)] cursor-pointer"
        >
          <Menu className="h-4 w-4" strokeWidth={1.75} />
        </button>

        {me && me.associations.length > 1 && (
          <select
            aria-label="انتخاب انجمن"
            value={me.association.id}
            onChange={(e) => switchAssociation(e.target.value)}
            className="h-9 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-recessed)] px-2.5 text-xs font-semibold text-[var(--ink-primary)] outline-none cursor-pointer max-w-[160px]"
          >
            {me.associations.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        )}

        {me && me.terms.length > 0 && (
          <select
            aria-label="انتخاب دوره"
            value={selectedTermId ?? ""}
            onChange={(e) => setSelectedTermId(e.target.value)}
            className="h-9 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--ink-primary)] outline-none cursor-pointer"
          >
            {me.terms.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} {t.isActive ? "(فعال)" : "(آرشیو)"}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onOpenCommandPalette}
          className="hidden sm:inline-flex h-9 items-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-recessed)]/70 px-3 text-xs text-[var(--ink-muted)] hover:bg-[var(--bg-recessed)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer"
        >
          <Search className="h-3.5 w-3.5" strokeWidth={1.75} />
          <span>جستجوی سریع</span>
          <kbd className="rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px]">
            Ctrl+K
          </kbd>
        </button>

        {me?.demoSwitcherEnabled && (
          <div className="hidden md:flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-recessed)]/60 px-2 h-9">
            <UserCog className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.75} />
            <select
              aria-label="تغییر سریع نقش دمو"
              value={me.user.username}
              onChange={(e) => switchDemoUser(e.target.value)}
              className="bg-transparent text-xs font-medium text-[var(--ink-primary)] outline-none cursor-pointer"
            >
              {DEMO_ROLES.map((r) => (
                <option key={r.username} value={r.username}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>
        )}

        <NotificationPopover />

        <button
          type="button"
          onClick={toggleTheme}
          aria-label="تغییر تم روشن و تاریک"
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-muted)] hover:bg-[var(--bg-recessed)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer"
        >
          {theme === "dark" ? (
            <Sun className="h-4 w-4" strokeWidth={1.75} />
          ) : (
            <Moon className="h-4 w-4" strokeWidth={1.75} />
          )}
        </button>

        <button
          type="button"
          onClick={logout}
          aria-label="خروج"
          title="خروج از حساب"
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-muted)] hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
        >
          <LogOut className="h-4 w-4" strokeWidth={1.75} />
        </button>
      </div>
    </header>
  );
}
