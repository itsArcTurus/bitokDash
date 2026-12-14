"use client";

import React from "react";
import { motion } from "motion/react";
import { Calendar, Columns3, Search, Table2, Wand2 } from "lucide-react";
import { useApp } from "@/components/providers/app-context";
import { Button } from "@/components/ui/button";

export type TaskViewMode = "table" | "kanban" | "calendar";
export type QuickFilterKey =
  | "all"
  | "mine"
  | "unassigned"
  | "overdue"
  | "pause_requested"
  | "blocked";

export function FilterBar({
  search,
  onSearchChange,
  quickFilter,
  onQuickFilterChange,
  bitFilter,
  onBitFilterChange,
  tagFilter,
  onTagFilterChange,
  tags,
  viewMode,
  onViewModeChange,
  onOpenAi,
}: {
  search: string;
  onSearchChange: (v: string) => void;
  quickFilter: QuickFilterKey;
  onQuickFilterChange: (v: QuickFilterKey) => void;
  bitFilter: string;
  onBitFilterChange: (v: string) => void;
  tagFilter: string;
  onTagFilterChange: (v: string) => void;
  tags: Array<{ id: string; name: string }>;
  viewMode: TaskViewMode;
  onViewModeChange: (v: TaskViewMode) => void;
  onOpenAi: () => void;
}) {
  const { me } = useApp();
  const canUseAi =
    Boolean(me?.permissions.isSecretary) ||
    (me?.permissions.coordinatedBitIds.length ?? 0) > 0;

  const chips: Array<{ key: QuickFilterKey; label: string }> = [
    { key: "all", label: "همه" },
    { key: "mine", label: "تسک‌های من" },
    { key: "unassigned", label: "فقط بدون مسئول" },
    { key: "overdue", label: "فقط عقب‌افتاده" },
    { key: "pause_requested", label: "درخواست وقفه / انصراف" },
    { key: "blocked", label: "متوقف‌شده" },
  ];

  const views: Array<{
    key: TaskViewMode;
    label: string;
    icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  }> = [
    { key: "kanban", label: "کانبان", icon: Columns3 },
    { key: "table", label: "جدول", icon: Table2 },
    { key: "calendar", label: "تقویم شمسی", icon: Calendar },
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search
              className="absolute right-3 top-2.5 h-4 w-4 text-[var(--ink-muted)]"
              strokeWidth={1.75}
            />
            <input
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="جستجو در عنوان و نام اعضا..."
              className="h-9 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] pr-9 pl-3 text-xs outline-none focus:border-[var(--accent)]"
            />
          </div>

          <select
            aria-label="فیلتر بیت"
            value={bitFilter}
            onChange={(e) => onBitFilterChange(e.target.value)}
            className="h-9 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs outline-none"
          >
            <option value="">همه بیت‌ها</option>
            {me?.bits.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>

          <select
            aria-label="فیلتر رویداد"
            value={tagFilter}
            onChange={(e) => onTagFilterChange(e.target.value)}
            className="h-9 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-xs outline-none"
          >
            <option value="">همه رویدادها / تگ‌ها</option>
            {tags.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          {canUseAi && (
            <Button variant="outline" size="sm" onClick={onOpenAi}>
              <Wand2 className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.75} />
              <span>تولید از هدف (AI)</span>
            </Button>
          )}

          <div className="inline-flex items-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recessed)] p-1">
            {views.map((v) => {
              const active = viewMode === v.key;
              return (
                <button
                  key={v.key}
                  type="button"
                  onClick={() => onViewModeChange(v.key)}
                  className={`relative inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                    active
                      ? "text-[var(--ink-primary)] font-semibold"
                      : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {active && (
                    <motion.div
                      layoutId="tasks-view-pill"
                      className="absolute inset-0 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-xs"
                      transition={{ type: "spring", stiffness: 450, damping: 35 }}
                    />
                  )}
                  <v.icon className="relative z-10 h-3.5 w-3.5" strokeWidth={1.75} />
                  <span className="relative z-10">{v.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {chips.map((c) => {
          const active = quickFilter === c.key;
          return (
            <button
              key={c.key}
              type="button"
              onClick={() => onQuickFilterChange(c.key)}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                active
                  ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              }`}
            >
              {c.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
