"use client";

import React, { useState } from "react";
import { Calendar, Columns3, Filter, Search, Table2, X } from "lucide-react";
import { useApp } from "@/components/providers/app-context";
import { toPersianDigits } from "@/lib/jalali";

export type TaskViewMode = "table" | "kanban" | "calendar";
export type QuickFilterKey =
  | "all"
  | "mine"
  | "attention"
  | "unassigned"
  | "overdue"
  | "pause_requested"
  | "paused"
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
}) {
  const { me } = useApp();
  const [filtersOpen, setFiltersOpen] = useState(false);

  const primaryTabs: Array<{ key: QuickFilterKey; label: string }> = [
    { key: "all", label: "همه" },
    { key: "mine", label: "تسک‌های من" },
    { key: "attention", label: "نیازمند توجه" },
  ];

  const views: Array<{
    key: TaskViewMode;
    label: string;
    icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  }> = [
    { key: "kanban", label: "بورد", icon: Columns3 },
    { key: "table", label: "جدول", icon: Table2 },
    { key: "calendar", label: "تقویم", icon: Calendar },
  ];

  const activeAdvancedCount =
    (bitFilter ? 1 : 0) +
    (tagFilter ? 1 : 0) +
    (quickFilter === "overdue" ||
    quickFilter === "pause_requested" ||
    quickFilter === "paused" ||
    quickFilter === "unassigned" ||
    quickFilter === "blocked"
      ? 1
      : 0);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        {/* Search + Clean Quick Tabs + Compact Filter Toggle */}
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
          <div className="relative w-full sm:w-56">
            <Search
              className="absolute right-3 top-2.5 h-3.5 w-3.5 text-[var(--ink-muted)]"
              strokeWidth={1.75}
            />
            <input
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="جستجو..."
              className="h-9 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] pr-8 pl-3 text-xs outline-none focus:border-[var(--accent)]"
            />
          </div>

          <div className="inline-flex items-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recessed)] p-1">
            {primaryTabs.map((tab) => {
              const active = quickFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => onQuickFilterChange(tab.key)}
                  className={`rounded-lg px-2.5 py-1 text-xs cursor-pointer transition-colors ${
                    active
                      ? "bg-[var(--bg-surface)] text-[var(--ink-primary)] font-semibold shadow-xs"
                      : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setFiltersOpen((o) => !o)}
            className={`inline-flex items-center gap-1.5 h-9 rounded-xl border px-3 text-xs cursor-pointer transition-colors ${
              filtersOpen || activeAdvancedCount > 0
                ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-medium"
                : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
            }`}
          >
            <Filter className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>فیلترها</span>
            {activeAdvancedCount > 0 && (
              <span className="rounded-full bg-[var(--accent)] text-white px-1.5 text-[10px] font-bold tabular-nums">
                {toPersianDigits(activeAdvancedCount)}
              </span>
            )}
          </button>
        </div>

        {/* Clean View Switcher */}
        <div className="inline-flex items-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recessed)] p-1">
          {views.map((v) => {
            const active = viewMode === v.key;
            return (
              <button
                key={v.key}
                type="button"
                onClick={() => onViewModeChange(v.key)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs cursor-pointer transition-colors ${
                  active
                    ? "bg-[var(--bg-surface)] text-[var(--ink-primary)] font-semibold shadow-xs"
                    : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                }`}
              >
                <v.icon className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>{v.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Collapsible Organized Filters Panel */}
      {filtersOpen && (
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 flex flex-wrap items-center gap-2.5">
          <select
            aria-label="فیلتر بیت"
            value={bitFilter}
            onChange={(e) => onBitFilterChange(e.target.value)}
            className="h-8 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs outline-none"
          >
            <option value="">همه بیت‌ها</option>
            {(me?.bits ?? [])
              .filter((b) => {
                if (me?.permissions.isSecretary) return true;
                const bitCircle = me?.circles.find((c) => c.id === b.id);
                const hasChild = me?.circles.some(
                  (c) => c.parentId === b.id && c.permissions.canView
                );
                return Boolean(bitCircle?.permissions.canView || hasChild);
              })
              .map((b) => (
                <option key={b.id} value={b.id}>
                  بیت: {b.name}
                </option>
              ))}
          </select>

          <select
            aria-label="فیلتر رویداد"
            value={tagFilter}
            onChange={(e) => onTagFilterChange(e.target.value)}
            className="h-8 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs outline-none"
          >
            <option value="">همه رویدادها</option>
            {tags.map((t) => (
              <option key={t.id} value={t.id}>
                رویداد: {t.name}
              </option>
            ))}
          </select>

          <select
            aria-label="فیلتر وضعیت خاص"
            value={
              quickFilter === "overdue" ||
              quickFilter === "pause_requested" ||
              quickFilter === "paused" ||
              quickFilter === "unassigned" ||
              quickFilter === "blocked"
                ? quickFilter
                : ""
            }
            onChange={(e) =>
              onQuickFilterChange((e.target.value || "all") as QuickFilterKey)
            }
            className="h-8 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs outline-none"
          >
            <option value="">همه وضعیت‌ها</option>
            <option value="unassigned">بدون مسئول</option>
            <option value="overdue">عقب‌افتاده از ددلاین</option>
            <option value="pause_requested">دارای درخواست باز (وقفه/انصراف)</option>
            <option value="paused">متوقف‌شده</option>
          </select>

          {activeAdvancedCount > 0 && (
            <button
              type="button"
              onClick={() => {
                onBitFilterChange("");
                onTagFilterChange("");
                onQuickFilterChange("all");
              }}
              className="inline-flex items-center gap-1 text-[11px] text-rose-600 hover:underline cursor-pointer mr-auto"
            >
              <X className="h-3 w-3" />
              <span>پاک کردن فیلترها</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
