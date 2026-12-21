"use client";

import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";

interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  widthClass?: string;
  headerExtra?: React.ReactNode;
  children: React.ReactNode;
}

export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  widthClass = "max-w-2xl",
  headerExtra,
  children,
}: DrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (typeof document === "undefined") return null;
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/35"
          />
          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-label={title}
            tabIndex={-1}
            initial={{ x: "-100%" }}
            animate={{ x: 0 }}
            exit={{ x: "-100%" }}
            transition={{ type: "spring", stiffness: 400, damping: 36 }}
            style={{ boxShadow: "var(--shadow-drawer)" }}
            className={`relative z-10 mr-auto flex h-full w-full ${widthClass} flex-col border-r border-[var(--border-hairline)] bg-[var(--bg-surface)]`}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[var(--border-hairline)] px-5 py-4">
              <div className="min-w-0">
                <h2 className="text-base font-bold text-[var(--ink-primary)] truncate">
                  {title}
                </h2>
                {subtitle && (
                  <p className="mt-0.5 text-xs text-[var(--ink-muted)] truncate">
                    {subtitle}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {headerExtra}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="بستن پنل"
                  className="rounded-lg p-1.5 text-[var(--ink-muted)] hover:bg-[var(--bg-recessed)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer"
                >
                  <X className="h-4 w-4" strokeWidth={1.75} />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>, document.body
  );
}
