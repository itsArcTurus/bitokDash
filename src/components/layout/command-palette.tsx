"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertTriangle,
  CheckSquare,
  FileBarChart2,
  KeyRound,
  LayoutDashboard,
  Layers,
  Moon,
  Search,
  Settings,
  Sparkles,
  Sun,
  Tag,
  Trash2,
  UserCheck,
  Wand2,
} from "lucide-react";
import { useApp } from "@/components/providers/app-context";
import { useTheme } from "@/components/providers/theme-provider";
import { TASK_STATUS_META } from "@/lib/constants";

interface QuickTask {
  id: string;
  title: string;
  bitName: string;
  status: keyof typeof TASK_STATUS_META;
}

interface PaletteItem {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  run: () => void;
}

export function CommandPalette({
  open,
  onClose,
  onOpenAiStudio,
}: {
  open: boolean;
  onClose: () => void;
  onOpenAiStudio?: () => void;
}) {
  const router = useRouter();
  const { me } = useApp();
  const { theme, toggleTheme } = useTheme();
  const [query, setQuery] = useState("");
  const [tasks, setTasks] = useState<QuickTask[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActiveIdx(0);
    fetch("/api/tasks", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { tasks: [] }))
      .then((d) => setTasks(d.tasks ?? []))
      .catch(() => {});
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    const q = query.trim().toLowerCase();
    const list: PaletteItem[] = [];

    const canCreate =
      Boolean(me?.permissions.isSecretary) ||
      (me?.permissions.coordinatedBitIds.length ?? 0) > 0;

    // Dynamic Immediate Actions
    if (canCreate && onOpenAiStudio) {
      list.push({
        id: "act-ai-studio",
        group: "عملیات سریع",
        label: "تولید تسک از هدف با هوش مصنوعی",
        hint: "استودیو AI",
        icon: Wand2,
        run: () => {
          onClose();
          onOpenAiStudio();
        },
      });
    }

    list.push({
      id: "act-my-tasks",
      group: "عملیات سریع",
      label: "رفتن به تسک‌های من",
      hint: "فیلتر فوری",
      icon: UserCheck,
      run: () => {
        onClose();
        router.push("/tasks?mine=true");
      },
    });

    list.push({
      id: "act-theme",
      group: "عملیات سریع",
      label: theme === "dark" ? "تغییر تم به حالت روشن" : "تغییر تم به حالت تاریک",
      hint: "ظاهر",
      icon: theme === "dark" ? Sun : Moon,
      run: () => {
        toggleTheme();
        onClose();
      },
    });

    if (me?.permissions.isSecretary) {
      list.push({
        id: "act-ai-key",
        group: "عملیات سریع",
        label: "تنظیم کلید API هوش مصنوعی (دبیر)",
        hint: "تنظیمات",
        icon: KeyRound,
        run: () => {
          onClose();
          router.push("/settings#ai-settings");
        },
      });
    }

    // Matching Tasks
    tasks
      .filter(
        (t) =>
          !q ||
          t.title.toLowerCase().includes(q) ||
          t.bitName.toLowerCase().includes(q)
      )
      .slice(0, q ? 8 : 4)
      .forEach((t) => {
        list.push({
          id: `task-${t.id}`,
          group: "تسک‌ها",
          label: t.title,
          hint: `${t.bitName} · ${TASK_STATUS_META[t.status].shortLabel}`,
          icon: t.status === "blocked" ? AlertTriangle : CheckSquare,
          run: () => {
            onClose();
            router.push(`/tasks?focus=${t.id}`);
          },
        });
      });

    // Matching Bits
    (me?.bits ?? [])
      .filter((b) => !q || b.name.toLowerCase().includes(q))
      .slice(0, 5)
      .forEach((b) => {
        list.push({
          id: `bit-${b.id}`,
          group: "بیت‌ها",
          label: `بیت ${b.name}`,
          hint: "مشاهده تیم و تسک‌ها",
          icon: Layers,
          run: () => {
            onClose();
            router.push(`/bits/${b.slug}`);
          },
        });
      });

    // Pages
    const pages = [
      { href: "/", label: "داشبورد دریل‌داون", icon: LayoutDashboard },
      { href: "/tasks", label: "فضای کار تسک‌ها (کانبان / جدول / تقویم)", icon: CheckSquare },
      { href: "/tags", label: "رویدادها و تگ‌ها", icon: Tag },
      { href: "/reports", label: "گزارش شورا و تاریخچه تغییرات", icon: FileBarChart2 },
      { href: "/trash", label: "حذف‌شده‌ها و بازیابی", icon: Trash2 },
      { href: "/settings", label: "تنظیمات، دوره‌ها و دعوت‌نامه", icon: Settings },
    ];
    pages.forEach((p) => {
      list.push({
        id: `page-${p.href}`,
        group: "صفحات",
        label: p.label,
        icon: p.icon,
        run: () => {
          onClose();
          router.push(p.href);
        },
      });
    });

    if (!q) return list.slice(0, 10);
    return list.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        (item.hint ?? "").toLowerCase().includes(q)
    );
  }, [query, tasks, me, theme, onClose, onOpenAiStudio, router, toggleTheme]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx((i) => (items.length ? (i + 1) % items.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) =>
        items.length ? (i - 1 + items.length) % items.length : 0
      );
    } else if (e.key === "Enter" && items[activeIdx]) {
      e.preventDefault();
      items[activeIdx].run();
    } else if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 pointer-events-auto">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/45 backdrop-blur-[2px]"
          />

          {/* Bottom-Anchored Dynamic Command Bar popping upward above the dock */}
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="فرمان سریع و جستجو"
            initial={{ opacity: 0, y: 18, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.97 }}
            transition={{ type: "spring", stiffness: 450, damping: 32 }}
            className="fixed bottom-20 left-1/2 -translate-x-1/2 z-10 w-[min(94vw,640px)] rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden"
          >
            <div className="max-h-[55vh] overflow-y-auto p-2 space-y-1">
              {items.length === 0 ? (
                <div className="py-8 text-center text-xs text-[var(--ink-muted)]">
                  نتیجه‌ای برای «{query}» پیدا نشد.
                </div>
              ) : (
                items.map((item, idx) => {
                  const selected = idx === activeIdx;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseEnter={() => setActiveIdx(idx)}
                      onClick={item.run}
                      className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-right text-xs transition-colors cursor-pointer ${
                        selected
                          ? "bg-[var(--accent-soft)] text-[var(--ink-primary)]"
                          : "text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <item.icon
                          className={`h-4 w-4 shrink-0 ${
                            selected ? "text-[var(--accent)]" : "text-[var(--ink-muted)]"
                          }`}
                          strokeWidth={1.75}
                        />
                        <span className="font-medium truncate">{item.label}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 text-[11px] text-[var(--ink-muted)]">
                        {item.hint && <span>{item.hint}</span>}
                        <span className="rounded bg-[var(--bg-recessed)] px-1.5 py-0.5 text-[10px]">
                          {item.group}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            <div className="flex items-center gap-2.5 border-t border-[var(--border-hairline)] bg-[var(--bg-recessed)]/60 px-4 py-3">
              <Sparkles className="h-4 w-4 text-[var(--accent)] shrink-0" strokeWidth={1.75} />
              <Search className="h-4 w-4 text-[var(--ink-muted)] shrink-0" strokeWidth={1.75} />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="جستجوی تسک، بیت، دستور سریع یا ابزار AI..."
                className="flex-1 bg-transparent text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-subtle)] outline-none"
              />
              <kbd className="rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] text-[var(--ink-muted)]">
                ↑↓ Enter
              </kbd>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
