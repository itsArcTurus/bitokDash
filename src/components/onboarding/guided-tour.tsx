"use client";

import React, { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Compass,
  Sparkles,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { toPersianDigits } from "@/lib/jalali";

interface TourStep {
  id: string;
  target?: string;
  badge: string;
  title: string;
  description: string;
  bullets?: string[];
}

const TOUR_STEPS: TourStep[] = [
  {
    id: "welcome",
    badge: "خوش‌آمدگویی",
    title: "به سامانه مدیریت انجمن «بیتوک» خوش آمدید!",
    description:
      "در بیتوک تمام کارهای انجمن علمی به‌صورت شفاف در ساختار «انجمن ← بیت‌ها ← رویدادها ← تسک‌ها» سازمان‌دهی می‌شوند تا همیشه بدانید چه برنامه‌هایی در جریان است و نقش شما کجاست.",
    bullets: [
      "انجمن از ۶ بیت تخصصی (مسابقات، آموزش، مسیر مهارت، نشست‌ها، فنی و رسانه) تشکیل شده است.",
      "اگر تازه با لینک دعوت وارد شده‌اید، فعلاً نقش پایه دارید و با دعوت به بیت‌ها یا رویدادها دسترسی‌های تخصصی دریافت می‌کنید.",
    ],
  },
  {
    id: "home-main",
    target: "home-main",
    badge: "صفحه اصلی",
    title: "کارتابل امروز و پیگیری کارها (خانه)",
    description:
      "هر زمان وارد سایت می‌شوید، این صفحه خلاصهٔ وضعیت شما را نشان می‌دهد: تسک‌های محول‌شده به شما، جلسات پیش‌رو (با امکان اعلام حضور) و رویدادهایی که در آن‌ها عضو هستید.",
  },
  {
    id: "dock-modules",
    target: "dock-modules",
    badge: "منوی اصلی",
    title: "دسترسی به تمام بخش‌های سایت (ماژول‌ها)",
    description:
      "از دکمهٔ «ماژول‌ها» در نوار پایین می‌توانید وارد همهٔ بخش‌های سامانه شوید:",
    bullets: [
      "بیت‌ها و رویدادها: آشنایی با تیم‌های تخصصی و رویدادهای فعال",
      "تقویم و جلسات: مشاهده تاریخ جلسات انجمن و سررسیدها",
      "اعضای انجمن و گزارش‌ها: فهرست اعضا، نقش‌ها و گزارش‌های دوره",
    ],
  },
  {
    id: "dock-comms",
    target: "dock-comms",
    badge: "همکاری تیمی",
    title: "ارتباطات و پیام‌رسان داخلی",
    description:
      "از این بخش می‌توانید مستقیم به سایر اعضای انجمن پیام بفرستید و فید رویدادها و تغییرات اخیر را دنبال کنید؛ بدون نیاز به جابه‌جایی بین پیام‌رسان‌های متفرقه.",
  },
  {
    id: "dock-dashboard",
    target: "dock-dashboard",
    badge: "تحلیل و وضعیت",
    title: "داشبورد تحلیلی و خط فرمان (Ctrl+K)",
    description:
      "در «داشبورد» نمودارهای پیشرفت و وضعیت کارهای مرتبط با خودتان را می‌بینید. همچنین با دکمهٔ «خط فرمان» یا کلید Ctrl+K می‌توانید سریع به هر بخش بپرید یا جستجو کنید.",
  },
  {
    id: "top-ask-ai",
    target: "top-ask-ai",
    badge: "دستیار هوشمند",
    title: "دستیار «از AI بپرس»",
    description:
      "هر سؤالی دربارهٔ قوانین انجمن، ساختار بیت‌ها، جلسات یا تسک‌های خودتان داشتید اینجا بپرسید. دستیار دقیقاً با توجه به دسترسی و صفحهٔ فعلی شما پاسخ می‌دهد و لینک مستقیم می‌سازد.",
  },
  {
    id: "top-profile",
    target: "top-profile",
    badge: "حساب و اعلانات",
    title: "اعلانات، دورهٔ انجمن و راهنمای مجدد",
    description:
      "در نوار بالا زنگ اعلانات را می‌بینید و از منوی پروفایل می‌توانید رمز عبور خود را تغییر دهید، بین تم روشن/تاریک جابه‌جا شوید یا هر زمان خواستید همین راهنما را دوباره باز کنید.",
  },
];

interface RectBox {
  top: number;
  left: number;
  width: number;
  height: number;
}

export function GuidedTour({
  open,
  onComplete,
}: {
  open: boolean;
  onComplete: () => void;
}) {
  const [stepIdx, setStepIdx] = useState(0);
  const [targetRect, setTargetRect] = useState<RectBox | null>(null);
  const [viewport, setViewport] = useState({ w: 1200, h: 800 });

  const step = TOUR_STEPS[stepIdx] ?? TOUR_STEPS[0];

  const measureTarget = useCallback(() => {
    if (typeof window === "undefined") return;
    setViewport({ w: window.innerWidth, h: window.innerHeight });

    if (!open || !step.target) {
      setTargetRect(null);
      return;
    }

    const el = document.querySelector(`[data-tour="${step.target}"]`);
    if (!el) {
      setTargetRect(null);
      return;
    }

    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) {
      setTargetRect(null);
      return;
    }

    setTargetRect({
      top: Math.max(4, rect.top - 6),
      left: Math.max(4, rect.left - 6),
      width: rect.width + 12,
      height: rect.height + 12,
    });
  }, [open, step.target]);

  useEffect(() => {
    if (!open) {
      setStepIdx(0);
      setTargetRect(null);
    }
  }, [open]);

  useLayoutEffect(() => {
    if (!open) return;
    if (step.target) {
      const el = document.querySelector(`[data-tour="${step.target}"]`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    }
    const raf = requestAnimationFrame(measureTarget);
    const timer = setTimeout(measureTarget, 160);
    window.addEventListener("resize", measureTarget);
    window.addEventListener("scroll", measureTarget, true);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      window.removeEventListener("resize", measureTarget);
      window.removeEventListener("scroll", measureTarget, true);
    };
  }, [open, stepIdx, step.target, measureTarget]);

  if (!open) return null;

  const isFirst = stepIdx === 0;
  const isLast = stepIdx === TOUR_STEPS.length - 1;

  // Compute safe popover position inside viewport
  const cardWidth = Math.min(380, viewport.w - 24);
  const estimatedCardHeight = step.bullets ? 280 : 210;

  let cardStyle: React.CSSProperties;
  if (!targetRect) {
    cardStyle = {
      top: "50%",
      left: "50%",
      transform: "translate(-50%, -50%)",
      width: cardWidth,
    };
  } else {
    const spaceBelow = viewport.h - (targetRect.top + targetRect.height);
    const placeAbove = spaceBelow < estimatedCardHeight + 20 && targetRect.top > estimatedCardHeight + 16;
    const rawTop = placeAbove
      ? targetRect.top - estimatedCardHeight - 12
      : targetRect.top + targetRect.height + 12;
    const clampedTop = Math.max(
      12,
      Math.min(rawTop, viewport.h - estimatedCardHeight - 12)
    );
    const centerLeft = targetRect.left + targetRect.width / 2 - cardWidth / 2;
    const clampedLeft = Math.max(
      12,
      Math.min(centerLeft, viewport.w - cardWidth - 12)
    );

    cardStyle = {
      top: clampedTop,
      left: clampedLeft,
      width: cardWidth,
    };
  }

  return (
    <div
      className="fixed inset-0 z-[80]"
      role="dialog"
      aria-modal="true"
      aria-label="راهنمای آشنایی با سامانه"
    >
      {/* Dimmed backdrop (spotlight hole if targetRect is present) */}
      {!targetRect ? (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-[1.5px]" />
      ) : (
        <motion.div
          initial={false}
          animate={{
            top: targetRect.top,
            left: targetRect.left,
            width: targetRect.width,
            height: targetRect.height,
          }}
          transition={{ type: "spring", stiffness: 360, damping: 32 }}
          style={{
            boxShadow: "0 0 0 9999px rgba(2, 6, 23, 0.62)",
          }}
          className="fixed rounded-xl ring-2 ring-[var(--accent)] pointer-events-none"
        />
      )}

      {/* Interactive Guide Card */}
      <AnimatePresence mode="wait">
        <motion.div
          key={step.id}
          initial={{ opacity: 0, y: 8, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -6, scale: 0.98 }}
          transition={{ duration: 0.16 }}
          style={cardStyle}
          className="fixed z-[81] rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 shadow-2xl space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
              {isFirst ? (
                <Sparkles className="h-3 w-3" />
              ) : (
                <Compass className="h-3 w-3" />
              )}
              <span>{step.badge}</span>
            </span>

            <div className="flex items-center gap-2">
              <span className="text-[11px] text-[var(--ink-muted)] tabular-nums">
                {toPersianDigits(stepIdx + 1)} از {toPersianDigits(TOUR_STEPS.length)}
              </span>
              <button
                type="button"
                onClick={onComplete}
                aria-label="بستن راهنما"
                className="rounded-lg p-1 text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] cursor-pointer transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <h3 className="text-sm font-bold text-[var(--ink-primary)]">
              {step.title}
            </h3>
            <p className="text-xs leading-6 text-[var(--ink-secondary)]">
              {step.description}
            </p>
            {step.bullets && step.bullets.length > 0 && (
              <ul className="list-disc pr-4 space-y-1 text-[11px] leading-5 text-[var(--ink-muted)] pt-0.5">
                {step.bullets.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-hairline)]">
            <button
              type="button"
              onClick={onComplete}
              className="text-[11px] font-medium text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer transition-colors"
            >
              رد کردن تور
            </button>

            <div className="flex items-center gap-1.5">
              {!isFirst && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                >
                  <ArrowRight className="h-3.5 w-3.5" />
                  <span>قبلی</span>
                </Button>
              )}

              {isLast ? (
                <Button type="button" size="sm" onClick={onComplete}>
                  <Check className="h-3.5 w-3.5" />
                  <span>پایان و شروع کار</span>
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  onClick={() =>
                    setStepIdx((i) => Math.min(TOUR_STEPS.length - 1, i + 1))
                  }
                >
                  <span>بعدی</span>
                  <ArrowLeft className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
