"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { TopPill } from "./top-pill";
import { BottomDock } from "./bottom-dock";
import { CommandPalette } from "./command-palette";
import { useApp } from "@/components/providers/app-context";
import { DashboardSkeleton } from "@/components/ui/skeleton";
import { AiDecomposeModal } from "@/components/tasks/ai-decompose-modal";
import { AskAiModal } from "@/components/ai/ask-ai-modal";

export function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { loading, me } = useApp();
  const [cmdOpen, setCmdOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [askAiOpen, setAskAiOpen] = useState(false);
  const [askAiInitialMsg, setAskAiInitialMsg] = useState<string>("");
  const [aiPrefillGoal, setAiPrefillGoal] = useState<string>("");
  const [aiPrefillBitId, setAiPrefillBitId] = useState<string | null>(null);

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
      <TopPill
        onOpenAskAi={
          me?.permissions.canUseAi
            ? () => {
                setAskAiInitialMsg("");
                setAskAiOpen(true);
              }
            : undefined
        }
      />
      <main className="flex-1 px-4 pt-6 pb-24 lg:px-8 max-w-[1380px] w-full mx-auto">
        {loading || !me ? <DashboardSkeleton /> : children}
      </main>
      <BottomDock onOpenCommandPalette={() => setCmdOpen(true)} />
      <CommandPalette
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        onOpenAiStudio={(prefillGoal, prefillBitId) => {
          setAiPrefillGoal(prefillGoal ?? "");
          setAiPrefillBitId(prefillBitId ?? null);
          setAiOpen(true);
        }}
        onOpenAskAi={(initialMessage) => {
          setAskAiInitialMsg(initialMessage ?? "");
          setAskAiOpen(true);
        }}
      />
      <AskAiModal
        open={askAiOpen}
        initialMessage={askAiInitialMsg}
        onClose={() => {
          setAskAiOpen(false);
          setAskAiInitialMsg("");
        }}
      />
      <AiDecomposeModal
        open={aiOpen}
        v2Mode
        initialGoal={aiPrefillGoal}
        initialBitId={aiPrefillBitId}
        onClose={() => {
          setAiOpen(false);
          setAiPrefillGoal("");
          setAiPrefillBitId(null);
        }}
        onCreated={(createdEventId) => {
          window.dispatchEvent(new Event("bitok:data-changed"));
          router.push(createdEventId ? `/events/${encodeURIComponent(createdEventId)}` : "/events");
        }}
      />
    </div>
  );
}
