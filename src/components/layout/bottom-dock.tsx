"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import {
  BarChart3,
  CheckSquare,
  FileBarChart2,
  Layers,
  LayoutDashboard,
  LayoutGrid,
  MessageSquare,
  Search,
  Settings,
  Sparkles,
  Tag,
  Trash2,
  UserCheck,
} from "lucide-react";
import { useApp } from "@/components/providers/app-context";
import { formatRelativeJalali } from "@/lib/jalali";

interface RecentFeedItem {
  id: string;
  title: string;
  body: string;
  taskId: string | null;
  createdAt: string;
}

export function BottomDock({
  onOpenCommandPalette,
}: {
  onOpenCommandPalette: () => void;
}) {
  const pathname = usePathname();
  const { me } = useApp();
  const [openMenu, setOpenMenu] = useState<"modules" | "comms" | null>(null);
  const [feed, setFeed] = useState<RecentFeedItem[]>([]);

  useEffect(() => {
    if (openMenu !== "comms") return;
    fetch("/api/notifications", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { notifications: [] }))
      .then((d) => setFeed((d.notifications ?? []).slice(0, 6)))
      .catch(() => {});
  }, [openMenu]);

  const canSeeTrash =
    me?.permissions.isSecretary ||
    (me?.permissions.coordinatedBitIds.length ?? 0) > 0;

  const modules = [
    { href: "/", label: "داشبورد دریل‌داون", icon: LayoutDashboard },
    { href: "/tasks", label: "فضای کار تسک‌ها", icon: CheckSquare },
    { href: "/tasks?mine=true", label: "تسک‌های من", icon: UserCheck },
    { href: "/bits", label: "بیت‌ها و تیم‌ها", icon: Layers },
    { href: "/tags", label: "رویدادها و تگ‌ها", icon: Tag },
    { href: "/reports", label: "گزارش شورا", icon: FileBarChart2 },
    ...(canSeeTrash
      ? [{ href: "/trash", label: "حذف‌شده‌ها", icon: Trash2 }]
      : []),
    { href: "/settings", label: "تنظیمات و AI", icon: Settings },
  ];

  return (
    <div className="no-print fixed bottom-4 left-1/2 -translate-x-1/2 z-40">
      <AnimatePresence>
        {openMenu && (
          <div
            className="fixed inset-0 z-[-1]"
            onClick={() => setOpenMenu(null)}
          />
        )}

        {openMenu === "modules" && (
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 440, damping: 32 }}
            className="absolute bottom-full left-1/2 -translate-x-1/2 mb-3 w-[min(92vw,420px)] rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 shadow-2xl"
          >
            <div className="px-2 pb-2 text-[11px] font-semibold text-[var(--ink-muted)]">
              ماژول‌های سامانه
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {modules.map((m) => {
                const active =
                  m.href === "/"
                    ? pathname === "/"
                    : pathname === m.href.split("?")[0];
                return (
                  <Link
                    key={m.href}
                    href={m.href}
                    onClick={() => setOpenMenu(null)}
                    className={`flex items-center gap-2 rounded-xl px-3 py-2.5 text-xs font-medium transition-colors ${
                      active
                        ? "bg-[var(--accent-soft)] text-[var(--accent)] font-semibold"
                        : "text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
                    }`}
                  >
                    <m.icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                    <span className="truncate">{m.label}</span>
                  </Link>
                );
              })}
            </div>
          </motion.div>
        )}

        {openMenu === "comms" && (
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 440, damping: 32 }}
            className="absolute bottom-full left-1/2 -translate-x-1/2 mb-3 w-[min(92vw,380px)] rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 shadow-2xl"
          >
            <div className="flex items-center justify-between px-1 pb-2 border-b border-[var(--border-hairline)]">
              <span className="text-xs font-bold text-[var(--ink-primary)]">
                ارتباطات و رویدادهای اخیر تیم
              </span>
              <Link
                href="/tasks"
                onClick={() => setOpenMenu(null)}
                className="text-[11px] text-[var(--accent)] hover:underline"
              >
                باز کردن تسک‌ها
              </Link>
            </div>
            <div className="mt-2 max-h-64 overflow-y-auto divide-y divide-[var(--border-hairline)]">
              {feed.length === 0 ? (
                <div className="py-6 text-center text-xs text-[var(--ink-muted)]">
                  پیام یا رویداد جدیدی ثبت نشده است.
                </div>
              ) : (
                feed.map((f) => (
                  <Link
                    key={f.id}
                    href={f.taskId ? `/tasks?focus=${f.taskId}` : "/tasks"}
                    onClick={() => setOpenMenu(null)}
                    className="block rounded-lg px-2 py-2.5 hover:bg-[var(--bg-hover)] transition-colors"
                  >
                    <div className="text-xs font-semibold text-[var(--ink-primary)]">
                      {f.title}
                    </div>
                    <p className="mt-0.5 text-[11px] text-[var(--ink-muted)] line-clamp-2">
                      {f.body}
                    </p>
                    <span className="mt-1 inline-block text-[10px] text-[var(--ink-subtle)] tabular-nums">
                      {formatRelativeJalali(f.createdAt).label}
                    </span>
                  </Link>
                ))
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* The Floating 4-Icon Wireframe Dock */}
      <nav
        aria-label="نوار ابزار پایین"
        className="flex items-center gap-1 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]/95 backdrop-blur-md px-2 py-1.5 shadow-2xl"
      >
        <button
          type="button"
          onClick={() =>
            setOpenMenu((m) => (m === "modules" ? null : "modules"))
          }
          title="ماژول‌ها"
          className={`flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
            openMenu === "modules"
              ? "bg-[var(--accent-soft)] text-[var(--accent)]"
              : "text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
          }`}
        >
          <LayoutGrid className="h-4 w-4" strokeWidth={1.75} />
          <span className="hidden sm:inline">ماژول‌ها</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setOpenMenu(null);
            onOpenCommandPalette();
          }}
          title="رادار مرکزی AI و فرمان سریع (Ctrl+K)"
          className="flex items-center gap-1.5 rounded-xl bg-[var(--bg-recessed)] border border-[var(--border-hairline)] px-3 py-2 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-hover)] hover:border-[var(--accent)] transition-colors cursor-pointer"
        >
          <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.75} />
          <Search className="h-3.5 w-3.5 sm:hidden" strokeWidth={1.75} />
          <span className="hidden sm:inline">فرمان و AI</span>
          <kbd className="hidden md:inline rounded bg-[var(--bg-surface)] border border-[var(--border-hairline)] px-1.5 py-0.5 text-[10px] text-[var(--ink-muted)]">
            Ctrl+K
          </kbd>
        </button>

        <button
          type="button"
          onClick={() => setOpenMenu((m) => (m === "comms" ? null : "comms"))}
          title="ارتباطات و رویدادها"
          className={`flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
            openMenu === "comms"
              ? "bg-[var(--accent-soft)] text-[var(--accent)]"
              : "text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
          }`}
        >
          <MessageSquare className="h-4 w-4" strokeWidth={1.75} />
          <span className="hidden sm:inline">ارتباطات</span>
        </button>

        <Link
          href="/"
          onClick={() => setOpenMenu(null)}
          title="داشبورد دریل‌داون"
          className={`flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition-colors ${
            pathname === "/"
              ? "bg-[var(--accent-soft)] text-[var(--accent)] font-semibold"
              : "text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
          }`}
        >
          <BarChart3 className="h-4 w-4" strokeWidth={1.75} />
          <span className="hidden sm:inline">دریل‌داون</span>
        </Link>
      </nav>
    </div>
  );
}
