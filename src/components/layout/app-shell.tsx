"use client";

import React, { useEffect, useState } from "react";
import { TopPill } from "./top-pill";
import { BottomDock } from "./bottom-dock";
import { CommandPalette } from "./command-palette";
import { useApp } from "@/components/providers/app-context";
import { DashboardSkeleton } from "@/components/ui/skeleton";
import { AiDecomposeModal } from "@/components/tasks/ai-decompose-modal";

export function AppShell({ children }: { children: React.ReactNode }) {
  const { loading, me } = useApp();
  const [cmdOpen, setCmdOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--ink-primary)] flex flex-col">
      <TopPill />
      <main className="flex-1 px-4 pt-6 pb-24 lg:px-8 max-w-[1380px] w-full mx-auto">
        {loading || !me ? <DashboardSkeleton /> : children}
      </main>
      <BottomDock onOpenCommandPalette={() => setCmdOpen(true)} />
      <CommandPalette
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        onOpenAiStudio={() => setAiOpen(true)}
      />
      <AiDecomposeModal
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        onCreated={() => window.location.reload()}
      />
    </div>
  );
}
