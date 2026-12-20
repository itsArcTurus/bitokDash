"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { TopPill } from "./top-pill";
import { BottomDock } from "./bottom-dock";
import { CommandPalette } from "./command-palette";
import { useApp } from "@/components/providers/app-context";
import { DashboardSkeleton } from "@/components/ui/skeleton";
import { AiDecomposeModal } from "@/components/tasks/ai-decompose-modal";
import { AskAiModal } from "@/components/ai/ask-ai-modal";
import { GuidedTour } from "@/components/onboarding/guided-tour";
import type { AskAiTabKey } from "@/lib/ai/types";

function resolveAskAiPageFocus(
  pathname: string,
  searchString: string
): {
  activeTab: AskAiTabKey;
  activePath: string;
  focusedCircleId?: string;
  focusedBitSlug?: string;
  focusedTaskId?: string;
} {
  const params = new URLSearchParams(searchString);
  const fullPath = searchString ? `${pathname}?${searchString}` : pathname;

  if (pathname.startsWith("/events/")) {
    const idPart = decodeURIComponent(pathname.slice("/events/".length).split("/")[0] || "");
    const taskParam = params.get("task") || undefined;
    return {
      activeTab: "event_detail",
      activePath: fullPath,
      focusedCircleId: idPart || undefined,
      focusedTaskId: taskParam,
    };
  }
  if (pathname.startsWith("/bits/")) {
    const slugPart = decodeURIComponent(pathname.slice("/bits/".length).split("/")[0] || "");
    return {
      activeTab: "bit_detail",
      activePath: fullPath,
      focusedBitSlug: slugPart || undefined,
    };
  }
  if (pathname === "/events") return { activeTab: "events", activePath: fullPath };
  if (pathname === "/tasks") {
    return {
      activeTab: "tasks",
      activePath: fullPath,
      focusedTaskId: params.get("focus") || undefined,
    };
  }
  if (pathname === "/bits") return { activeTab: "bits", activePath: fullPath };
  if (pathname === "/tags") return { activeTab: "tags", activePath: fullPath };
  if (pathname === "/meetings") return { activeTab: "meetings", activePath: fullPath };
  if (pathname === "/members") return { activeTab: "members", activePath: fullPath };
  if (pathname === "/dashboard") return { activeTab: "dashboard", activePath: fullPath };
  if (pathname.startsWith("/reports")) return { activeTab: "reports", activePath: fullPath };
  if (pathname === "/settings") return { activeTab: "settings", activePath: fullPath };
  if (pathname === "/trash") return { activeTab: "trash", activePath: fullPath };
  return { activeTab: "home", activePath: fullPath || "/" };
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "/";
  const router = useRouter();
  const { loading, me, refreshMe } = useApp();
  const [cmdOpen, setCmdOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [askAiOpen, setAskAiOpen] = useState(false);
  const [askAiInitialMsg, setAskAiInitialMsg] = useState<string>("");
  const [aiPrefillGoal, setAiPrefillGoal] = useState<string>("");
  const [aiPrefillBitId, setAiPrefillBitId] = useState<string | null>(null);
  const [searchSnapshot, setSearchSnapshot] = useState("");
  const [tourOpen, setTourOpen] = useState(false);
  const tourAutoTriggeredFor = useRef<string | null>(null);

  useEffect(() => {
    if (
      !loading &&
      me &&
      !me.user.onboardingCompleted &&
      pathname === "/" &&
      tourAutoTriggeredFor.current !== me.user.id
    ) {
      tourAutoTriggeredFor.current = me.user.id;
      const timer = setTimeout(() => setTourOpen(true), 420);
      return () => clearTimeout(timer);
    }
  }, [loading, me, pathname]);

  const handleCompleteTour = useCallback(async () => {
    setTourOpen(false);
    try {
      await fetch("/api/auth/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ completed: true }),
      });
      await refreshMe();
    } catch {
      // ignore transient network error
    }
  }, [refreshMe]);

  const handleStartTour = useCallback(() => {
    if (pathname !== "/") {
      router.push("/");
    }
    setTourOpen(true);
  }, [pathname, router]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setSearchSnapshot(window.location.search.replace(/^\?/, ""));
    }
  }, [pathname, askAiOpen]);

  const askFocus = useMemo(
    () => resolveAskAiPageFocus(pathname, searchSnapshot),
    [pathname, searchSnapshot]
  );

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
        onStartTour={me ? handleStartTour : undefined}
        onOpenAskAi={
          me
            ? () => {
                setAskAiInitialMsg("");
                if (typeof window !== "undefined") {
                  setSearchSnapshot(window.location.search.replace(/^\?/, ""));
                }
                setAskAiOpen(true);
              }
            : undefined
        }
      />
      <main
        data-tour="home-main"
        className="flex-1 px-4 pt-6 pb-24 lg:px-8 max-w-[1380px] w-full mx-auto"
      >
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
          if (typeof window !== "undefined") {
            setSearchSnapshot(window.location.search.replace(/^\?/, ""));
          }
          setAskAiOpen(true);
        }}
      />
      <AskAiModal
        open={askAiOpen}
        initialMessage={askAiInitialMsg}
        activeTab={askFocus.activeTab}
        activePath={askFocus.activePath}
        focusedCircleId={askFocus.focusedCircleId}
        focusedBitSlug={askFocus.focusedBitSlug}
        focusedTaskId={askFocus.focusedTaskId}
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
      <GuidedTour open={tourOpen} onComplete={handleCompleteTour} />
    </div>
  );
}
