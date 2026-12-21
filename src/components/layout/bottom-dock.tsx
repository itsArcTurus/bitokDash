"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import {
  BarChart3,
  Bell,
  CalendarClock,
  CheckSquare,
  FileBarChart2,
  FolderKanban,
  Home,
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
  Users,
} from "lucide-react";
import { useApp } from "@/components/providers/app-context";
import { formatRelativeJalali, toPersianDigits } from "@/lib/jalali";
import { SimpleMessenger } from "@/components/comms/simple-messenger";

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
  const dockRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!openMenu) return;
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !dockRef.current?.contains(event.target)) setOpenMenu(null);
    };
    const closeWithEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenMenu(null);
    };
    document.addEventListener("pointerdown", closeOutside, true);
    document.addEventListener("keydown", closeWithEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside, true);
      document.removeEventListener("keydown", closeWithEscape);
    };
  }, [openMenu]);
  const [commsTab, setCommsTab] = useState<"messages" | "events">("messages");
  const [chatPeerId, setChatPeerId] = useState<string | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [feed, setFeed] = useState<RecentFeedItem[]>([]);

  useEffect(() => {
    setUnreadCount(me?.unreadMessagesCount ?? 0);
  }, [me?.unreadMessagesCount]);

  // Listen for direct-message triggers from Members table or Command Palette
  useEffect(() => {
    const onOpenChat = (e: Event) => {
      const detail = (e as CustomEvent<{ peerId?: string }>).detail;
      setChatPeerId(detail?.peerId ?? null);
      setCommsTab("messages");
      setOpenMenu("comms");
    };
    window.addEventListener("bitok:open-chat", onOpenChat);
    return () => window.removeEventListener("bitok:open-chat", onOpenChat);
  }, []);

  useEffect(() => {
    if (openMenu !== "comms" || commsTab !== "events") return;
    fetch("/api/notifications", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { notifications: [] }))
      .then((d) => setFeed((d.notifications ?? []).slice(0, 6)))
      .catch(() => {});
  }, [openMenu, commsTab]);

  const canSeeTrash = Boolean(
    me?.permissions.canViewTrash ??
      (me?.permissions.isSecretary ||
        (me?.permissions.coordinatedBitIds.length ?? 0) > 0 ||
        (me?.permissions.coordinatedEventIds?.length ?? 0) > 0 ||
        (me?.permissions.mentoredRoleIds?.length ?? 0) > 0)
  );

  const modules = [
    { href: "/", label: "خانه (برنامه امروز)", icon: Home },
    { href: "/dashboard", label: "داشبورد تحلیلی", icon: LayoutDashboard },
    { href: "/meetings", label: "تقویم و جلسات انجمن", icon: CalendarClock },
    { href: "/tasks", label: "فهرست تسک‌ها", icon: CheckSquare },
    { href: "/events", label: "فهرست رویدادها", icon: FolderKanban },
    { href: "/tasks?mine=true", label: "تسک‌های من", icon: UserCheck },
    { href: "/tags", label: "نقش‌ها و منتورها", icon: Tag },
    { href: "/bits", label: "بیت‌ها و تیم‌ها", icon: Layers },
    { href: "/members", label: "اعضای انجمن", icon: Users },
    { href: "/reports", label: "گزارش‌ها", icon: FileBarChart2 },
    ...(canSeeTrash
      ? [{ href: "/trash", label: "حذف‌شده‌ها", icon: Trash2 }]
      : []),
    { href: "/settings", label: "تنظیمات و پروفایل", icon: Settings },
  ];

  return (
    <div ref={dockRef} className="no-print fixed bottom-4 left-1/2 -translate-x-1/2 z-40">
      <AnimatePresence>
        {openMenu === "modules" && (
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 440, damping: 32 }}
            className="absolute bottom-full left-1/2 -translate-x-1/2 mb-3 w-[min(92vw,420px)] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-elevated)]"
          >
            <div className="px-2 pb-2 text-[11px] font-semibold text-[var(--ink-muted)]">
              ماژول‌های سامانه
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {modules.map((m) => {
                const active =
                  m.href === "/"
                    ? pathname === "/"
                    : m.href.includes("?")
                      ? false
                      : pathname === m.href ||
                        (m.href === "/events" && pathname.startsWith("/events/"));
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
            className="absolute bottom-full left-1/2 -translate-x-1/2 mb-3 w-[min(94vw,430px)] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-elevated)] space-y-3"
          >
            <div className="flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-2.5">
              <span className="text-xs font-bold text-[var(--ink-primary)]">
                ارتباطات و پیام‌رسان تیم
              </span>
              <div className="inline-flex items-center gap-1 rounded-xl bg-[var(--bg-recessed)] p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setCommsTab("messages")}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium transition-colors cursor-pointer ${
                    commsTab === "messages"
                      ? "bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs"
                      : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  <MessageSquare className="h-3 w-3" strokeWidth={1.75} />
                  <span>پیام‌ها</span>
                  {unreadCount > 0 && (
                    <span className="rounded-full bg-[var(--accent)] px-1.5 text-[9px] font-bold text-white tabular-nums">
                      {toPersianDigits(unreadCount)}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setCommsTab("events")}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium transition-colors cursor-pointer ${
                    commsTab === "events"
                      ? "bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs"
                      : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  <Bell className="h-3 w-3" strokeWidth={1.75} />
                  <span>رویدادها</span>
                </button>
              </div>
            </div>

            {commsTab === "messages" ? (
              <SimpleMessenger
                initialPeerId={chatPeerId}
                onUnreadChange={(n) => setUnreadCount(n)}
              />
            ) : (
              <div className="max-h-72 overflow-y-auto divide-y divide-[var(--border-hairline)]">
                {feed.length === 0 ? (
                  <div className="py-8 text-center text-xs text-[var(--ink-muted)]">
                    رویداد جدیدی ثبت نشده است.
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
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* The Floating 4-Icon Dock (Home moved to Top Header) */}
      <nav
        aria-label="نوار ابزار پایین"
        className="flex items-center gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]/95 backdrop-blur-md p-1.5 shadow-[var(--shadow-elevated)]"
      >
        <button
          type="button"
          data-tour="dock-modules"
          onClick={() =>
            setOpenMenu((m) => (m === "modules" ? null : "modules"))
          }
          title="ماژول‌ها"
          className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
            openMenu === "modules"
              ? "bg-[var(--bg-recessed)] text-[var(--ink-primary)] font-semibold"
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
          title="خط فرمان، ساخت سریع تسک و AI (Ctrl+K)"
          className="flex items-center gap-2 rounded-lg bg-[var(--bg-recessed)] border border-[var(--border-hairline)] px-3 py-2 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-hover)] hover:border-[var(--border-strong)] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
        >
          <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.75} />
          <Search className="h-3.5 w-3.5 sm:hidden" strokeWidth={1.75} />
          <span className="hidden sm:inline">خط فرمان</span>
          <kbd className="hidden md:inline rounded bg-[var(--bg-surface)] border border-[var(--border-hairline)] px-1.5 py-0.5 text-[10px] text-[var(--ink-muted)]">
            Ctrl+K
          </kbd>
        </button>

        <button
          type="button"
          data-tour="dock-comms"
          onClick={() => {
            setChatPeerId(null);
            setOpenMenu((m) => (m === "comms" ? null : "comms"));
          }}
          title="ارتباطات و پیام‌رسان"
          className={`relative flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
            openMenu === "comms"
              ? "bg-[var(--bg-recessed)] text-[var(--ink-primary)] font-semibold"
              : "text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
          }`}
        >
          <MessageSquare className="h-4 w-4" strokeWidth={1.75} />
          <span className="hidden sm:inline">ارتباطات</span>
          {unreadCount > 0 && (
            <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--accent)] px-1 text-[10px] font-bold text-white tabular-nums">
              {toPersianDigits(unreadCount)}
            </span>
          )}
        </button>

        <Link
          href="/dashboard"
          data-tour="dock-dashboard"
          onClick={() => setOpenMenu(null)}
          title="داشبورد"
          className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
            pathname.startsWith("/dashboard")
              ? "bg-[var(--bg-recessed)] text-[var(--ink-primary)] font-semibold"
              : "text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
          }`}
        >
          <BarChart3 className="h-4 w-4" strokeWidth={1.75} />
          <span className="hidden sm:inline">داشبورد</span>
        </Link>
      </nav>
    </div>
  );
}
