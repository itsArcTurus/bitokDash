"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import {
  CheckSquare,
  FileBarChart2,
  LayoutDashboard,
  Layers,
  Settings,
  ShieldCheck,
  Tag,
  Trash2,
  UserCheck,
  X,
} from "lucide-react";
import { useApp } from "@/components/providers/app-context";

const NAV_LINKS = [
  { href: "/", label: "داشبورد و تحلیل", icon: LayoutDashboard },
  { href: "/tasks", label: "فضای کار تسک‌ها", icon: CheckSquare },
  { href: "/tasks?mine=true", label: "تسک‌های من", icon: UserCheck },
  { href: "/bits", label: "بیت‌ها و تیم‌ها", icon: Layers },
  { href: "/tags", label: "رویدادها و تگ‌ها", icon: Tag },
  { href: "/reports", label: "گزارش‌ها و تاریخچه", icon: FileBarChart2 },
  { href: "/trash", label: "حذف‌شده‌ها", icon: Trash2, managersOnly: true },
  { href: "/settings", label: "تنظیمات و دعوت", icon: Settings },
];

export function Sidebar({
  mobileOpen,
  onCloseMobile,
}: {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}) {
  const pathname = usePathname();
  const { me } = useApp();

  const canSeeTrash =
    me?.permissions.isSecretary ||
    (me?.permissions.coordinatedBitIds.length ?? 0) > 0;

  const roleSummary = me?.permissions.isSecretary
    ? "دبیر انجمن"
    : (me?.permissions.coordinatedBitIds.length ?? 0) > 0
      ? "کوردینیتور بیت"
      : (me?.permissions.memberBitIds.length ?? 0) > 0
        ? "عضو بیت"
        : (me?.permissions.mentorBitIds.length ?? 0) > 0
          ? "منتور تخصصی"
          : "عضو انجمن";

  const content = (
    <div className="flex h-full flex-col bg-[var(--bg-recessed)] border-l border-[var(--border-hairline)]">
      <div className="flex items-center justify-between px-4 py-4 border-b border-[var(--border-hairline)]">
        <Link href="/" className="flex items-center gap-2.5" onClick={onCloseMobile}>
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent)] text-white font-bold text-sm shadow-xs">
            ب
          </div>
          <div>
            <div className="text-sm font-bold text-[var(--ink-primary)] leading-tight">
              سامانه بیتوک
            </div>
            <div className="text-[11px] text-[var(--ink-muted)] truncate max-w-[140px]">
              {me?.association.name ?? "مدیریت انجمن"}
            </div>
          </div>
        </Link>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden rounded-lg p-1.5 text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] cursor-pointer"
        >
          <X className="h-4 w-4" strokeWidth={1.75} />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {NAV_LINKS.filter((item) => !item.managersOnly || canSeeTrash).map(
          (item) => {
            const baseHref = item.href.split("?")[0];
            const isActive =
              item.href === "/"
                ? pathname === "/"
                : item.href.includes("?")
                  ? false
                  : pathname === baseHref ||
                    (baseHref !== "/" && pathname.startsWith(`${baseHref}/`));

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onCloseMobile}
                className={`relative flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-medium transition-colors ${
                  isActive
                    ? "text-[var(--ink-primary)] font-semibold"
                    : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]/60"
                }`}
              >
                {isActive && (
                  <motion.div
                    layoutId="sidebar-active-pill"
                    className="absolute inset-0 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-xs"
                    transition={{ type: "spring", stiffness: 450, damping: 35 }}
                  />
                )}
                <item.icon
                  className={`relative z-10 h-4 w-4 ${
                    isActive ? "text-[var(--accent)]" : ""
                  }`}
                  strokeWidth={1.75}
                />
                <span className="relative z-10">{item.label}</span>
              </Link>
            );
          }
        )}

        {(me?.bits.length ?? 0) > 0 && (
          <div className="pt-5">
            <div className="px-3 pb-2 text-[11px] font-semibold text-[var(--ink-subtle)]">
              بیت‌های فعال
            </div>
            <div className="space-y-0.5">
              {me?.bits.slice(0, 6).map((b) => (
                <Link
                  key={b.id}
                  href={`/bits/${b.slug}`}
                  onClick={onCloseMobile}
                  className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs transition-colors ${
                    pathname === `/bits/${b.slug}`
                      ? "bg-[var(--bg-surface)] text-[var(--ink-primary)] font-semibold border border-[var(--border-hairline)]"
                      : "text-[var(--ink-muted)] hover:bg-[var(--bg-hover)]/60 hover:text-[var(--ink-primary)]"
                  }`}
                >
                  <span
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: b.color }}
                  />
                  <span className="truncate">{b.name}</span>
                </Link>
              ))}
            </div>
          </div>
        )}
      </nav>

      {me && (
        <div className="border-t border-[var(--border-hairline)] p-3">
          <div className="flex items-center gap-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] px-3 py-2.5">
            <div
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
              style={{ backgroundColor: me.user.avatarColor }}
            >
              {me.user.fullName.slice(0, 1)}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-[var(--ink-primary)] truncate">
                {me.user.fullName}
              </div>
              <div className="flex items-center gap-1 text-[10px] text-[var(--ink-muted)]">
                <ShieldCheck className="h-3 w-3 text-[var(--accent)]" strokeWidth={1.75} />
                <span>{roleSummary}</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <>
      <aside className="no-print hidden lg:block w-64 shrink-0 h-screen sticky top-0">
        {content}
      </aside>
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 w-64 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
