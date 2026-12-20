"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowUpLeft,
  Bot,
  Check,
  RotateCcw,
  Send,
  Sparkles,
  User,
} from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { useApp } from "@/components/providers/app-context";
import type { AiUsage, AskAiTabKey, ProposedAiAction } from "@/lib/ai/types";

interface ChatTurn {
  id: string;
  role: "user" | "assistant";
  content: string;
  source?: "gemini" | "openai_compatible" | "fallback";
  model?: string;
  usage?: AiUsage;
  errorDetail?: string;
  warnings?: string[];
  proposedActions?: ProposedAiAction[];
  selectedActionIds?: string[];
  applied?: boolean;
}

const TAB_LABELS_FA: Record<AskAiTabKey, string> = {
  home: "خانه",
  events: "فهرست رویدادها",
  event_detail: "جزئیات رویداد",
  tasks: "تسک‌های تکی",
  bits: "بیت‌ها و تیم‌ها",
  bit_detail: "جزئیات بیت",
  tags: "نقش‌ها و منتورها",
  meetings: "تقویم و جلسات",
  members: "اعضای انجمن",
  dashboard: "داشبورد تحلیلی",
  reports: "گزارش‌ها",
  settings: "تنظیمات",
  trash: "حذف‌شده‌ها",
};

function getStarterPrompts(tab?: AskAiTabKey): string[] {
  if (tab === "event_detail") {
    return [
      "وضعیت و گلوگاه‌های این رویداد چیه؟",
      "تسک‌های بدون مسئول یا متوقف این رویداد رو چطور حل کنم؟",
      "برای این رویداد چه تسک‌ها یا زیرتسک‌هایی پیشنهاد می‌دی؟",
      "همکاری‌های بین‌بیتی این رویداد چیا هستن؟",
    ];
  }
  if (tab === "bit_detail" || tab === "bits") {
    return [
      "رویدادها و تسک‌های فعال این بیت در چه وضعیتین؟",
      "بار کاری اعضای این بیت چطوره و کجا مشکل داریم؟",
      "مدل همکاری با BitMedia چطور کار می‌کنه؟",
    ];
  }
  if (tab === "meetings") {
    return [
      "جلسات پیش‌رو و تسک‌های نزدیک به سررسید چیا هستن؟",
      "آیا تسک عقب‌افتاده‌ای داریم؟",
    ];
  }
  if (tab === "tasks") {
    return [
      "کدوم تسک‌های من الان باز یا نیازمند توجه هستن؟",
      "چرا تسک‌های رویدادی با تسک‌های تکی فرق دارن؟",
    ];
  }
  return [
    "وضعیت تسک‌های من چیه؟",
    "کدوم تسک‌ها یا درخواست‌ها نیاز به اقدام دارن؟",
    "جلسات پیش‌رو چیا هستن؟",
    "قوانین سطح دایره‌ها و نقش‌های بیتوک چطور کار می‌کنن؟",
  ];
}

export function AskAiModal({
  open,
  onClose,
  initialMessage,
  activeTab,
  activePath,
  focusedCircleId,
  focusedBitSlug,
  focusedTaskId,
}: {
  open: boolean;
  onClose: () => void;
  initialMessage?: string;
  activeTab?: AskAiTabKey;
  activePath?: string;
  focusedCircleId?: string;
  focusedBitSlug?: string;
  focusedTaskId?: string;
}) {
  const router = useRouter();
  const { me } = useApp();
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

  const focusLabel = useMemo(() => {
    if (focusedCircleId && me?.circles) {
      const matched = me.circles.find((c) => c.id === focusedCircleId);
      if (matched) return `${TAB_LABELS_FA[activeTab ?? "event_detail"]}: ${matched.title}`;
    }
    if (focusedBitSlug && me?.circles) {
      const matched = me.circles.find(
        (c) => c.kind === "bit" && c.slug?.toLowerCase() === focusedBitSlug.toLowerCase()
      );
      if (matched) return `بیت ${matched.title}`;
    }
    if (activeTab) return `تب ${TAB_LABELS_FA[activeTab]}`;
    return null;
  }, [activeTab, focusedBitSlug, focusedCircleId, me?.circles]);

  const starterPrompts = useMemo(() => getStarterPrompts(activeTab), [activeTab]);

  const sendMessage = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (text.length < 2 || sending) return;

    const userTurn: ChatTurn = {
      id: `u-${Date.now()}`,
      role: "user",
      content: text,
    };

    const history = turns.slice(-6).map((t) => ({
      role: t.role,
      content: t.content,
    }));

    setTurns((prev) => [...prev, userTurn]);
    if (!textOverride) setInput("");
    setSending(true);

    try {
      const contextPayload =
        activeTab || activePath || focusedCircleId || focusedBitSlug || focusedTaskId
          ? {
              ...(activeTab ? { activeTab } : {}),
              ...(activePath ? { activePath } : {}),
              ...(focusedCircleId ? { circleId: focusedCircleId } : {}),
              ...(focusedBitSlug ? { bitSlug: focusedBitSlug } : {}),
              ...(focusedTaskId ? { taskId: focusedTaskId } : {}),
            }
          : undefined;

      const res = await fetch("/api/ai/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: text,
          history,
          context: contextPayload,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "خطا در دریافت پاسخ هوش مصنوعی.", "error");
        return;
      }

      const actions = (data.proposedActions ?? []) as ProposedAiAction[];
      const dbActionIds = actions
        .filter((a) => a.type !== "navigate")
        .map((a) => a.id);

      const assistantTurn: ChatTurn = {
        id: `a-${Date.now()}`,
        role: "assistant",
        content: data.answer,
        source: data.source,
        model: data.model,
        usage: data.usage,
        errorDetail: data.errorDetail,
        warnings: data.warnings,
        proposedActions: actions,
        selectedActionIds: dbActionIds,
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
    const dbActions = (turn.proposedActions ?? []).filter(
      (a) => a.type !== "navigate" && (turn.selectedActionIds ?? []).includes(a.id)
    );
    if (dbActions.length === 0) return;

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
      <div className="flex flex-col gap-3">
        {(focusLabel || turns.length > 0) && (
          <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--ink-muted)]">
            {focusLabel ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-recessed)] px-2.5 py-0.5">
                <Sparkles className="h-3 w-3 text-[var(--accent)]" />
                <span>تمرکز فعلی: {focusLabel} (امکان پرسش از کل سامانه باز است)</span>
              </span>
            ) : (
              <span />
            )}
            {turns.length > 0 && (
              <button
                type="button"
                onClick={() => setTurns([])}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 hover:bg-[var(--bg-hover)] text-[var(--ink-secondary)] cursor-pointer transition-colors"
              >
                <RotateCcw className="h-3 w-3" />
                <span>گفتگوی جدید</span>
              </button>
            )}
          </div>
        )}

        <div className="max-h-[52vh] min-h-[220px] overflow-y-auto space-y-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recessed)]/40 p-3">
          {turns.length === 0 ? (
            <div className="space-y-3 py-4 text-center">
              <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-[var(--accent)]/10 text-[var(--accent)]">
                <Sparkles className="h-5 w-5" strokeWidth={1.75} />
              </div>
              <p className="text-xs text-[var(--ink-muted)] leading-6">
                دربارهٔ تسک‌ها، رویدادها، درخواست‌ها، جلسات یا ساختار انجمن بپرسید. در صورت وجود مشکل، لینک مستقیم و پیشنهاد حل خودکار (فقط پس از تایید شما) نمایش داده می‌شود.
              </p>
              <div className="flex flex-wrap justify-center gap-1.5 pt-1">
                {starterPrompts.map((sample) => (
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
            turns.map((turn) => {
              const navActions = (turn.proposedActions ?? []).filter(
                (a): a is Extract<ProposedAiAction, { type: "navigate" }> =>
                  a.type === "navigate"
              );
              const dbActions = (turn.proposedActions ?? []).filter(
                (a) => a.type !== "navigate"
              );

              return (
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

                    {turn.role === "assistant" && navActions.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {navActions.map((nav) => (
                          <button
                            key={nav.id}
                            type="button"
                            onClick={() => {
                              onClose();
                              router.push(nav.path);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--accent)]/30 bg-[var(--accent)]/8 px-2.5 py-1 text-[11px] font-medium text-[var(--accent)] hover:bg-[var(--accent)]/15 transition-colors cursor-pointer"
                          >
                            <span>{nav.label}</span>
                            <ArrowUpLeft className="h-3 w-3" />
                          </button>
                        ))}
                      </div>
                    )}

                    {turn.role === "assistant" && dbActions.length > 0 && (
                      <div className="mt-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-recessed)]/50 p-2.5 space-y-2">
                        <div className="text-[11px] font-semibold text-[var(--ink-secondary)]">
                          اقدامات پیشنهادی برای حل خودکار (منتظر تایید شما):
                        </div>
                        <div className="space-y-1.5">
                          {dbActions.map((act) => {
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
                                  {act.type === "create_tasks" && (
                                    <ul className="list-disc pr-4 text-[10px] text-[var(--ink-muted)]">
                                      {act.tasks.map((t, idx) => (
                                        <li key={idx}>
                                          {t.title}
                                          {t.assigneeName ? ` (${t.assigneeName})` : ""}
                                        </li>
                                      ))}
                                    </ul>
                                  )}
                                  {act.type === "assign_task" && (
                                    <div className="text-[10px] text-[var(--ink-muted)]">
                                      مسئول جدید: {act.assigneeName ?? "بدون مسئول"}
                                    </div>
                                  )}
                                  {act.type === "submit_request" && (
                                    <div className="text-[10px] text-[var(--ink-muted)]">
                                      نوع: {act.kind === "pause" ? "وقفه" : "انصراف"} · {act.reason}
                                    </div>
                                  )}
                                  {act.type === "resolve_request" && (
                                    <div className="text-[10px] text-[var(--ink-muted)]">
                                      تصمیم: {act.decision === "approved" ? "تایید درخواست" : "رد درخواست"}
                                      {act.decisionNote ? ` · ${act.decisionNote}` : ""}
                                    </div>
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
                              disabled={
                                dbActions.filter((a) =>
                                  (turn.selectedActionIds ?? []).includes(a.id)
                                ).length === 0
                              }
                              onClick={() => applySelectedActions(turn)}
                            >
                              تایید و اعمال تغییرات
                            </Button>
                          )}
                        </div>
                      </div>
                    )}

                    {turn.role === "assistant" && turn.warnings && turn.warnings.length > 0 && (
                      <div className="text-[10px] text-amber-600 dark:text-amber-400">
                        {turn.warnings[0]}
                      </div>
                    )}

                    {turn.role === "assistant" && turn.source && (
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)]/60 pt-1.5 text-[10px] text-[var(--ink-subtle)]">
                        {turn.source === "fallback" ? (
                          <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                            <AlertTriangle className="h-3 w-3 shrink-0" />
                            <span>
                              پاسخ آفلاین{turn.errorDetail ? ` (${turn.errorDetail.slice(0, 90)})` : ""}
                            </span>
                            {me?.permissions.isSecretary && (
                              <Link
                                href="/settings#ai-settings"
                                onClick={onClose}
                                className="underline hover:text-[var(--accent)] mr-1"
                              >
                                تنظیمات AI
                              </Link>
                            )}
                          </span>
                        ) : (
                          <span>
                            {turn.model ?? turn.source}
                            {turn.usage?.totalTokens ? ` · ${turn.usage.totalTokens} توکن` : ""}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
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
