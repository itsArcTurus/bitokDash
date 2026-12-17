"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search, X } from "lucide-react";
import type { TaskStatus } from "@/lib/constants";

export interface SelectableTaskOption {
  id: string;
  title: string;
  bitName?: string;
  status?: TaskStatus;
}

export function SearchableTaskSelect({
  tasks,
  value,
  onChange,
  placeholder = "انتخاب تسک پیش‌نیاز...",
  emptyLabel = "تسک باز یا قابل انتخابی یافت نشد",
  excludeIds = [],
  disabled = false,
  ariaLabel = "انتخاب تسک",
  compact = false,
}: {
  tasks: SelectableTaskOption[];
  value: string;
  onChange: (taskId: string) => void;
  placeholder?: string;
  emptyLabel?: string;
  excludeIds?: string[];
  disabled?: boolean;
  ariaLabel?: string;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const excludeSet = useMemo(() => new Set(excludeIds), [excludeIds]);

  const activeTasks = useMemo(() => {
    return tasks.filter(
      (t) =>
        !excludeSet.has(t.id) &&
        t.status !== "completed" &&
        t.status !== "cancelled"
    );
  }, [tasks, excludeSet]);

  const filteredTasks = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return activeTasks;
    return activeTasks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        (t.bitName ?? "").toLowerCase().includes(q)
    );
  }, [activeTasks, query]);

  const selectedTask = useMemo(
    () => activeTasks.find((t) => t.id === value) ?? tasks.find((t) => t.id === value) ?? null,
    [activeTasks, tasks, value]
  );

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 20);
    } else {
      setQuery("");
    }
  }, [open]);

  return (
    <div ref={containerRef} className="relative w-full">
      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={disabled}
          aria-label={ariaLabel}
          aria-expanded={open}
          aria-haspopup="listbox"
          onClick={() => setOpen((o) => !o)}
          className={`flex w-full items-center justify-between gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-right text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--accent)] disabled:opacity-50 cursor-pointer ${
            compact ? "h-8" : "h-9"
          }`}
        >
          <span
            className={`truncate ${
              selectedTask ? "text-[var(--ink-primary)] font-medium" : "text-[var(--ink-muted)]"
            }`}
          >
            {selectedTask
              ? `${selectedTask.bitName ? `[${selectedTask.bitName}] ` : ""}${selectedTask.title}`
              : placeholder}
          </span>
          <div className="flex items-center gap-1 shrink-0">
            {value && (
              <span
                role="button"
                tabIndex={0}
                aria-label="پاک کردن انتخاب"
                onClick={(e) => {
                  e.stopPropagation();
                  onChange("");
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.stopPropagation();
                    onChange("");
                  }
                }}
                className="rounded p-0.5 text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
              >
                <X className="h-3 w-3" />
              </span>
            )}
            <ChevronDown
              className={`h-3.5 w-3.5 text-[var(--ink-muted)] transition-transform ${
                open ? "rotate-180" : ""
              }`}
            />
          </div>
        </button>
      </div>

      {open && (
        <div
          role="listbox"
          className="absolute right-0 left-0 top-full z-50 mt-1 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-xl overflow-hidden"
        >
          <div className="flex items-center gap-2 border-b border-[var(--border-hairline)] px-2.5 py-2 bg-[var(--bg-canvas)]">
            <Search className="h-3.5 w-3.5 text-[var(--ink-muted)] shrink-0" />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="جستجوی عنوان یا بیت تسک..."
              className="w-full bg-transparent text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-subtle)] outline-none"
            />
          </div>

          <div className="max-h-52 overflow-y-auto p-1 space-y-0.5">
            {filteredTasks.length === 0 ? (
              <div className="px-3 py-4 text-center text-[11px] text-[var(--ink-muted)]">
                {emptyLabel}
              </div>
            ) : (
              filteredTasks.map((t) => {
                const isSelected = t.id === value;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      onChange(t.id);
                      setOpen(false);
                    }}
                    className={`w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-right text-xs cursor-pointer transition-colors ${
                      isSelected
                        ? "bg-[var(--accent-soft)] text-[var(--accent)] font-semibold"
                        : "text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
                    }`}
                  >
                    <span className="truncate">{t.title}</span>
                    {t.bitName && (
                      <span className="shrink-0 rounded-md bg-[var(--bg-recessed)] px-1.5 py-0.5 text-[10px] text-[var(--ink-muted)]">
                        {t.bitName}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
