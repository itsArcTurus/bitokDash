"use client";

import React, { useEffect, useState } from "react";
import { animate, useMotionValue, useReducedMotion } from "motion/react";
import { toPersianDigits } from "@/lib/jalali";

export function AnimatedNumber({
  value,
  suffix = "",
  className = "",
}: {
  value: number;
  suffix?: string;
  className?: string;
}) {
  const shouldReduceMotion = useReducedMotion();
  const safeValue = Number.isFinite(value) ? value : 0;
  const motionValue = useMotionValue(0);
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    const unsubscribe = motionValue.on("change", (latest) => {
      setDisplay(latest);
    });
    return () => unsubscribe();
  }, [motionValue]);

  useEffect(() => {
    if (shouldReduceMotion) {
      motionValue.set(safeValue);
      setDisplay(safeValue);
      return;
    }

    const controls = animate(motionValue, safeValue, {
      duration: 0.65,
      ease: [0.23, 1, 0.32, 1],
    });
    return () => controls.stop();
  }, [motionValue, safeValue, shouldReduceMotion]);

  return (
    <span className={`tabular-nums ${className}`}>
      {toPersianDigits(Math.round(display))}
      {suffix}
    </span>
  );
}
