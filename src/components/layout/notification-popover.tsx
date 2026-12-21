"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell, CalendarClock, CheckCheck, Clock } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { formatRelativeJalali } from "@/lib/jalali";

interface NotificationItem {
  id: string;
  type: string;
  href: string;
  title: string;
  body: string;
  isRead: boolean;
  createdAt: string;
}

export function NotificationPopover() {
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    function closeOutside(event: PointerEvent) {
      if (event.target instanceof Node && !panelRef.current?.contains(event.target)) setOpen(false);
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", closeOutside, true);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside, true);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const load = async () => {
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setItems(data.notifications ?? []);
      setUnreadCount(data.unreadCount ?? 0);
    } catch {
      // ignore transient
    }
  };

  useEffect(() => {
    load();
    const timer = setInterval(load, 25000);
    return () => clearInterval(timer);
  }, []);

  const markAllRead = async () => {
    setUnreadCount(0);
    setItems((prev) => prev.map((i) => ({ ...i, isRead: true })));
    await fetch("/api/notifications/read-all", { method: "POST" });
  };

  return (
    <div ref={panelRef} className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen((o) => !o);
          if (!open) load();
        }}
        aria-label="کارتابل اعلان‌ها"
        className="relative flex h-7 w-7 items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer"
      >
        <Bell className="h-4 w-4" strokeWidth={1.75} />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -left-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white tabular-nums">
            {unreadCount}
          </span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <>
            <motion.div
              initial={{ opacity: 0, y: 6, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 4, scale: 0.97 }}
              transition={{ duration: 0.15 }}
              className="absolute -left-14 sm:left-0 top-full z-50 mt-2 w-[min(20rem,calc(100vw-4rem))] sm:w-96 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-xl overflow-hidden"
            >
              <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-4 py-3">
                <span className="text-xs font-bold text-[var(--ink-primary)]">
                  اعلان‌های هدفمند
                </span>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={markAllRead}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent)] hover:underline cursor-pointer"
                  >
                    <CheckCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
                    خوانده شد همه
                  </button>
                )}
              </div>

              <div className="max-h-80 overflow-y-auto divide-y divide-[var(--border-hairline)]">
                {items.length === 0 ? (
                  <div className="px-4 py-8 text-center text-xs text-[var(--ink-muted)]">
                    هیچ اعلان جدیدی ندارید.
                  </div>
                ) : (
                  items.map((n) => (
                    <Link
                      key={n.id}
                      href={n.href}
                      onClick={() => setOpen(false)}
                      className={`block px-4 py-3 hover:bg-[var(--bg-hover)] transition-colors ${
                        !n.isRead ? "bg-[var(--accent-soft)]" : ""
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-primary)]">
                          {n.type === "meeting" && (
                            <CalendarClock
                              className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]"
                              strokeWidth={1.75}
                            />
                          )}
                          <span>{n.title}</span>
                        </span>
                        {!n.isRead && (
                          <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[var(--accent)]" />
                        )}
                      </div>
                      <p className="mt-1 text-xs leading-5 text-[var(--ink-muted)]">
                        {n.body}
                      </p>
                      <span className="mt-1.5 inline-flex items-center gap-1 text-[10px] text-[var(--ink-subtle)] tabular-nums">
                        <Clock className="h-3 w-3" strokeWidth={1.75} />
                        {formatRelativeJalali(n.createdAt).label}
                      </span>
                    </Link>
                  ))
                )}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
