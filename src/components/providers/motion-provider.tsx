"use client";

import React from "react";
import { MotionConfig } from "motion/react";

export function MotionProvider({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig
      reducedMotion="user"
      transition={{
        type: "spring",
        stiffness: 420,
        damping: 34,
        mass: 0.85,
      }}
    >
      {children}
    </MotionConfig>
  );
}
