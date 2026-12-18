"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Bot, Check, Send, Sparkles, User } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import type { ProposedAiAction } from "@/lib/ai/types";

interface ChatTurn {
  id: string;
  role: "user" | "assistant";
  content: string;
  source?: string;
  proposedActions?: ProposedAiAction[];
  selectedActionIds?: string[];
  applied?: boolean;
}

const STARTER_PROMPTS = [
  "وضعیت تسک‌های من چیه؟",
  "کدوم درخواست‌ها منتظر بررسی‌اند؟",
  "جلسات پیش‌رو چیا هستن؟",
  "این تسک رو به زیرتسک‌های ساده‌تر بشکن",
];

export function AskAiModal({
  open,
  onClose,
  initialMessage,
  focusedCircleId,
  focusedTaskId,
}: {
  open: boolean;
  onClose: () => void;
  initialMessage?: string;
  focusedCircleId?: string;
  focusedTaskId?: string;
}) {
  const router = useRouter();
  const { showToast } = useToast();

  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [applyingTurnId, setApplyingTurnId] = useState<string | null>(null);
  const [turns, setTurns] = useState<ChatTurn[]>([]);

  useEffect(() => {
    if (!open) return;
    if (initialMessage?.trim()) {
      setInput(initialMessage.trim());
    }
  }, [open, initialMessage]);

  const sendMessage = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (text.length < 2 || sending) return;

    const userTurn: ChatTurn = {
      id: `u-${Date.now()}`,
      role: "user",
      content: text,
    };

    const history = turns.slice(-8).map((t) => ({
      role: t.role,
      content: t.content,
    }));

    setTurns((prev) => [...prev, userTurn]);
    if (!textOverride) setInput("");
    setSending(true);

    try {
      const res = await fetch("/api/ai/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: text,
          history,
          context:
            focusedCircleId || focusedTaskId
              ? { circleId: focusedCircleId, taskId: focusedTaskId }
              : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "خطا در دریافت پاسخ هوش مصنوعی.", "error");
        return;
      }

      const actions = (data.proposedActions ?? []) as ProposedAiAction[];
      const assistantTurn: ChatTurn = {
        id: `a-${Date.now()}`,
        role: "assistant",
        content: data.answer,
        source: data.source,
        proposedActions: actions,
        selectedActionIds: actions.map((a) => a.id),
        applied: false,
      };
      setTurns((prev) => [...prev, assistantTurn]);
    } catch {
      showToast("ارتباط با سرور دستیار برقرار نشد.", "error");
    } finally {
      setSending(false);
    }
  };

  const toggleAction = (turnId: string, actionId: string) => {
    setTurns((prev) =>
      prev.map((t) => {
        if (t.id !== turnId) return t;
        const current = new Set(t.selectedActionIds ?? []);
        if (current.has(actionId)) current.delete(actionId);
        else current.add(actionId);
        return { ...t, selectedActionIds: Array.from(current) };
      })
    );
  };

  const applySelectedActions = async (turn: ChatTurn) => {
    const selected = (turn.proposedActions ?? []).filter((a) =>
      (turn.selectedActionIds ?? []).includes(a.id)
    );
    if (selected.length === 0) return;

    const navActions = selected.filter(
      (a): a is Extract<ProposedAiAction, { type: "navigate" }> =>
        a.type === "navigate"
    );
    const dbActions = selected.filter((a) => a.type !== "navigate");

    if (dbActions.length === 0 && navActions.length > 0) {
      onClose();
      router.push(navActions[0].path);
      return;
    }

    setApplyingTurnId(turn.id);
    try {
      const res = await fetch("/api/ai/ask/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actions: dbActions }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "اعمال تغییرات ناموفق بود.", "error");
        return;
      }

      const okCount = Number(data.appliedCount ?? 0);
      if (okCount > 0) {
        showToast("تغییرات تاییدشده با موفقیت اعمال شدند.", "success");
        setTurns((prev) =>
          prev.map((t) => (t.id === turn.id ? { ...t, applied: true } : t))
        );
        window.dispatchEvent(new Event("bitok:data-changed"));
      } else {
        const firstErr = data.results?.find((r: { ok: boolean; error?: string }) => !r.ok)?.error;
        showToast(firstErr || "تغییری اعمال نشد.", "error");
      }

      if (navActions.length > 0) {
        onClose();
        router.push(navActions[0].path);
      }
    } finally {
      setApplyingTurnId(null);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="از AI بپرس"
      maxWidthClass="max-w-2xl"
    >
      <div className="flex flex-col gap-4">
        <div className="max-h-[52vh] min-h-[220px] overflow-y-auto space-y-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recessed)]/40 p-3">
          {turns.length === 0 ? (
            <div className="space-y-3 py-4 text-center">
              <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-[var(--accent)]/10 text-[var(--accent)]">
                <Sparkles className="h-5 w-5" strokeWidth={1.75} />
              </div>
              <p className="text-xs text-[var(--ink-muted)] leading-6">
                می‌توانید دربارهٔ وضعیت تسک‌ها، دایره‌ها، درخواست‌ها، جلسات یا شکستن تسک به زیرتسک بپرسید. تغییرات فقط پس از تایید شما اعمال می‌شوند.
              </p>
              <div className="flex flex-wrap justify-center gap-1.5 pt-1">
                {STARTER_PROMPTS.map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => sendMessage(sample)}
                    className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1 text-[11px] text-[var(--ink-secondary)] hover:border-[var(--accent)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer"
                  >
                    {sample}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            turns.map((turn) => (
              <div
                key={turn.id}
                className={`flex gap-2.5 ${
                  turn.role === "user" ? "flex-row-reverse" : "flex-row"
                }`}
              >
                <div
                  className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                    turn.role === "user"
                      ? "bg-[var(--accent)] text-white"
                      : "bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--accent)]"
                  }`}
                >
                  {turn.role === "user" ? (
                    <User className="h-3.5 w-3.5" />
                  ) : (
                    <Bot className="h-3.5 w-3.5" />
                  )}
                </div>

                <div
                  className={`max-w-[85%] space-y-2.5 rounded-xl px-3.5 py-2.5 text-xs leading-6 ${
                    turn.role === "user"
                      ? "bg-[var(--accent)] text-white"
                      : "bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--ink-primary)]"
                  }`}
                >
                  <div className="whitespace-pre-wrap">{turn.content}</div>

                  {turn.role === "assistant" &&
                    turn.proposedActions &&
                    turn.proposedActions.length > 0 && (
                      <div className="mt-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-recessed)]/50 p-2.5 space-y-2">
                        <div className="text-[11px] font-semibold text-[var(--ink-secondary)]">
                          تغییرات پیشنهادی (منتظر تایید شما):
                        </div>
                        <div className="space-y-1.5">
                          {turn.proposedActions.map((act) => {
                            const checked = (turn.selectedActionIds ?? []).includes(
                              act.id
                            );
                            return (
                              <label
                                key={act.id}
                                className="flex items-start gap-2 text-[11px] text-[var(--ink-primary)] cursor-pointer"
                              >
                                <input
                                  type="checkbox"
                                  disabled={turn.applied}
                                  checked={checked}
                                  onChange={() => toggleAction(turn.id, act.id)}
                                  className="mt-1 accent-[var(--accent)]"
                                />
                                <div className="space-y-0.5">
                                  <div className="font-medium">{act.label}</div>
                                  {act.type === "create_subtasks" && (
                                    <ul className="list-disc pr-4 text-[10px] text-[var(--ink-muted)]">
                                      {act.subtasks.map((st, idx) => (
                                        <li key={idx}>
                                          {st.title}
                                          {st.assigneeName ? ` (${st.assigneeName})` : ""}
                                        </li>
                                      ))}
                                    </ul>
                                  )}
                                </div>
                              </label>
                            );
                          })}
                        </div>

                        <div className="flex items-center justify-end pt-1">
                          {turn.applied ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                              <Check className="h-3.5 w-3.5" />
                              اعمال شد
                            </span>
                          ) : (
                            <Button
                              size="sm"
                              type="button"
                              loading={applyingTurnId === turn.id}
                              disabled={(turn.selectedActionIds ?? []).length === 0}
                              onClick={() => applySelectedActions(turn)}
                            >
                              تایید و اعمال تغییرات
                            </Button>
                          )}
                        </div>
                      </div>
                    )}
                </div>
              </div>
            ))
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage();
          }}
          className="flex items-center gap-2"
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="سؤال یا دستور خود را بنویسید..."
            className="h-10 flex-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs outline-none focus:border-[var(--accent)]"
          />
          <Button type="submit" loading={sending} disabled={input.trim().length < 2}>
            <Send className="h-3.5 w-3.5" />
            <span>ارسال</span>
          </Button>
        </form>
      </div>
    </Modal>
  );
}
