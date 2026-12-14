"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import {
  CheckSquare,
  FileBarChart2,
  LayoutDashboard,
  Layers,
  Search,
  Settings,
  Tag,
  Trash2,
} from "lucide-react";
import { useApp } from "@/components/providers/app-context";
import { TASK_STATUS_META } from "@/lib/constants";

interface QuickTask {
  id: string;
  title: string;
  bitName: string;
  status: keyof typeof TASK_STATUS_META;
}

export function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const { me } = useApp();
  const [query, setQuery] = useState("");
  const [tasks, setTasks] = useState<QuickTask[]>([]);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    fetch("/api/tasks", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { tasks: [] }))
      .then((d) => setTasks(d.tasks ?? []))
      .catch(() => {});
  }, [open]);

  const navItems = [
    { label: "داشبورد و تحلیل دریل‌داون", href: "/", icon: LayoutDashboard },
    { label: "فضای کار تسک‌ها (کانبان / جدول / تقویم)", href: "/tasks", icon: CheckSquare },
    { label: "بیت‌ها و تیم‌های تخصصی", href: "/bits", icon: Layers },
    { label: "رویدادها و تگ‌ها", href: "/tags", icon: Tag },
    { label: "گزارش شورا و تاریخچه تغییرات", href: "/reports", icon: FileBarChart2 },
    { label: "حذف‌شده‌ها و بازیابی", href: "/trash", icon: Trash2 },
    { label: "تنظیمات، دوره‌ها و دعوت‌نامه", href: "/settings", icon: Settings },
  ];

  const q = query.trim().toLowerCase();
  const filteredNav = navItems.filter((n) => n.label.toLowerCase().includes(q));
  const filteredBits = (me?.bits ?? []).filter((b) =>
    b.name.toLowerCase().includes(q)
  );
  const filteredTasks = tasks
    .filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.bitName.toLowerCase().includes(q)
    )
    .slice(0, 6);

  const go = (href: string) => {
    onClose();
    router.push(href);
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/40"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: -6 }}
            transition={{ duration: 0.15 }}
            className="relative z-10 w-full max-w-xl rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden"
          >
            <div className="flex items-center gap-2.5 border-b border-[var(--border-hairline)] px-4 py-3">
              <Search className="h-4 w-4 text-[var(--ink-muted)]" strokeWidth={1.75} />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="جستجوی سریع تسک‌ها، بیت‌ها یا صفحات..."
                className="flex-1 bg-transparent text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-subtle)] outline-none"
              />
              <kbd className="rounded border border-[var(--border-hairline)] bg-[var(--bg-recessed)] px-1.5 py-0.5 text-[10px] text-[var(--ink-muted)]">
                ESC
              </kbd>
            </div>

            <div className="max-h-96 overflow-y-auto p-2 space-y-3">
              {filteredTasks.length > 0 && (
                <div>
                  <div className="px-2 py-1 text-[11px] font-semibold text-[var(--ink-muted)]">
                    تسک‌ها
                  </div>
                  {filteredTasks.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => go(`/tasks?focus=${t.id}`)}
                      className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-right text-xs hover:bg-[var(--bg-recessed)] cursor-pointer"
                    >
                      <span className="font-medium text-[var(--ink-primary)] truncate">
                        {t.title}
                      </span>
                      <span className="shrink-0 text-[11px] text-[var(--ink-muted)]">
                        {t.bitName} · {TASK_STATUS_META[t.status].shortLabel}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {filteredBits.length > 0 && (
                <div>
                  <div className="px-2 py-1 text-[11px] font-semibold text-[var(--ink-muted)]">
                    بیت‌های تخصصی
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {filteredBits.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => go(`/bits/${b.slug}`)}
                        className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-right text-xs hover:bg-[var(--bg-recessed)] cursor-pointer"
                      >
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: b.color }}
                        />
                        <span className="font-medium text-[var(--ink-primary)] truncate">
                          {b.name}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {filteredNav.length > 0 && (
                <div>
                  <div className="px-2 py-1 text-[11px] font-semibold text-[var(--ink-muted)]">
                    صفحات سامانه
                  </div>
                  {filteredNav.map((n) => (
                    <button
                      key={n.href}
                      type="button"
                      onClick={() => go(n.href)}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-right text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-recessed)] cursor-pointer"
                    >
                      <n.icon className="h-4 w-4 text-[var(--ink-muted)]" strokeWidth={1.75} />
                      <span>{n.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
