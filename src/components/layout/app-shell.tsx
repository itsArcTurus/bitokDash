"use client";

import React, { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { TopPill } from "./top-pill";
import { BottomDock } from "./bottom-dock";
import { CommandPalette } from "./command-palette";
import { useApp } from "@/components/providers/app-context";
import { DashboardSkeleton } from "@/components/ui/skeleton";
import { AiDecomposeModal } from "@/components/tasks/ai-decompose-modal";
import { AskAiModal } from "@/components/ai/ask-ai-modal";

export function AppShell({ children }: { children: React.ReactNode }) {
  const params = useParams();
  const router = useRouter();
  const { loading, me, loadError, refreshMe } = useApp();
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
        onOpenAskAi={() => {
          setAskAiInitialMsg("");
          setAskAiOpen(true);
        }}
      />
      <main className="flex-1 px-4 pt-6 pb-24 lg:px-8 max-w-[1380px] w-full mx-auto">
        {loadError ? (
          <section role="alert" className="bk">
            <p>{loadError}</p>
            <button className="primary" onClick={() => void refreshMe()}>تلاش دوباره</button>
          </section>
        ) : loading || !me ? <DashboardSkeleton /> : children}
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
        focusedCircleId={String(params.id??params.slug??"")||undefined}
        open={askAiOpen}
        initialMessage={askAiInitialMsg}
        onClose={() => {
          setAskAiOpen(false);
          setAskAiInitialMsg("");
        }}
      />
      <AiDecomposeModal
        open={aiOpen}
        initialGoal={aiPrefillGoal}
        initialBitId={aiPrefillBitId}
        onClose={() => {
          setAiOpen(false);
          setAiPrefillGoal("");
          setAiPrefillBitId(null);
        }}
        onCreated={(createdTagId) => {
          window.dispatchEvent(new Event("bitok:data-changed"));
          router.push(createdTagId ? `/tasks?tagId=${encodeURIComponent(createdTagId)}` : "/tasks");
        }}
      />
    </div>
  );
}
