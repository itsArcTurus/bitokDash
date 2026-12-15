"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Search, Send } from "lucide-react";
import { useApp } from "@/components/providers/app-context";
import { useToast } from "@/components/ui/toast";
import { formatJalali, toPersianDigits } from "@/lib/jalali";

interface PeerInfo {
  id: string;
  username: string;
  fullName: string;
  avatarColor: string;
  associationRole: "secretary" | "member";
}

interface ConversationSummary {
  peer: PeerInfo;
  unreadCount: number;
  lastMessage: {
    content: string;
    createdAt: string;
    fromMe: boolean;
  } | null;
}

interface DirectMessageRow {
  id: string;
  senderId: string;
  recipientId: string;
  content: string;
  isRead: boolean;
  createdAt: string;
}

function formatMessageTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (sameDay) return toPersianDigits(`${hh}:${mm}`);
  return `${formatJalali(date, "short")} · ${toPersianDigits(`${hh}:${mm}`)}`;
}

export function SimpleMessenger({
  initialPeerId,
  onUnreadChange,
}: {
  initialPeerId?: string | null;
  onUnreadChange?: (count: number) => void;
}) {
  const { me } = useApp();
  const { showToast } = useToast();
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [search, setSearch] = useState("");

  const [activePeerId, setActivePeerId] = useState<string | null>(
    initialPeerId ?? null
  );
  const [activePeer, setActivePeer] = useState<PeerInfo | null>(null);
  const [messages, setMessages] = useState<DirectMessageRow[]>([]);
  const [loadingThread, setLoadingThread] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);

  const threadEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (initialPeerId) {
      setActivePeerId(initialPeerId);
    }
  }, [initialPeerId]);

  const loadConversations = useCallback(async () => {
    try {
      const res = await fetch("/api/messages", { cache: "no-store" });
      if (res.ok) {
        const d = await res.json();
        setConversations(d.conversations ?? []);
        onUnreadChange?.(Number(d.totalUnread ?? 0));
      }
    } finally {
      setLoadingList(false);
    }
  }, [onUnreadChange]);

  const loadThread = useCallback(
    async (peerId: string, silent = false) => {
      if (!silent) setLoadingThread(true);
      try {
        const res = await fetch(`/api/messages/${encodeURIComponent(peerId)}`, {
          cache: "no-store",
        });
        if (res.ok) {
          const d = await res.json();
          setActivePeer(d.peer ?? null);
          setMessages(d.messages ?? []);
          // Refresh unread counts after marking thread read
          loadConversations();
        }
      } finally {
        if (!silent) setLoadingThread(false);
      }
    },
    [loadConversations]
  );

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (!activePeerId) return;
    loadThread(activePeerId, false);
    const interval = setInterval(() => {
      loadThread(activePeerId, true);
    }, 4500);
    return () => clearInterval(interval);
  }, [activePeerId, loadThread]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, activePeerId]);

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePeerId || !draft.trim() || sending) return;
    const text = draft.trim();
    setSending(true);
    try {
      const res = await fetch(
        `/api/messages/${encodeURIComponent(activePeerId)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content: text }),
        }
      );
      const d = await res.json();
      if (!res.ok) {
        showToast(d.error || "ارسال پیام ناموفق بود.", "error");
        return;
      }
      setDraft("");
      if (d.message) {
        setMessages((prev) => [...prev, d.message]);
      }
      loadConversations();
    } finally {
      setSending(false);
    }
  };

  const filteredConversations = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.peer.fullName.toLowerCase().includes(q) ||
        c.peer.username.toLowerCase().includes(q)
    );
  }, [conversations, search]);

  if (activePeerId) {
    const fallbackPeer =
      activePeer ??
      conversations.find((c) => c.peer.id === activePeerId)?.peer ??
      null;

    return (
      <div className="flex flex-col h-[340px]">
        {/* Chat Header */}
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border-hairline)]">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => {
                setActivePeerId(null);
                setActivePeer(null);
                setMessages([]);
                loadConversations();
              }}
              title="بازگشت به لیست اعضا"
              className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-[var(--bg-hover)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer shrink-0"
            >
              <ArrowRight className="h-4 w-4" />
            </button>
            {fallbackPeer && (
              <>
                <span
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white"
                  style={{ backgroundColor: fallbackPeer.avatarColor }}
                >
                  {fallbackPeer.fullName.slice(0, 1)}
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[var(--ink-primary)] truncate">
                    {fallbackPeer.fullName}
                  </div>
                  <div
                    dir="ltr"
                    className="text-[10px] text-[var(--ink-muted)] font-mono text-right"
                  >
                    @{fallbackPeer.username}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Messages Thread */}
        <div className="flex-1 overflow-y-auto py-2.5 space-y-2 px-1">
          {loadingThread ? (
            <div className="py-10 text-center text-xs text-[var(--ink-muted)]">
              در حال بارگذاری گفتگو...
            </div>
          ) : messages.length === 0 ? (
            <div className="py-10 text-center text-xs text-[var(--ink-muted)]">
              هنوز پیامی ردوبدل نشده. اولین پیام را بفرستید!
            </div>
          ) : (
            messages.map((m) => {
              const mine = m.senderId === me?.user.id;
              return (
                <div
                  key={m.id}
                  className={`flex flex-col ${
                    mine ? "items-start" : "items-end"
                  }`}
                >
                  <div
                    className={`max-w-[82%] rounded-2xl px-3 py-2 text-xs leading-5 break-words whitespace-pre-wrap ${
                      mine
                        ? "bg-[var(--accent)] text-white rounded-tr-sm"
                        : "bg-[var(--bg-recessed)] text-[var(--ink-primary)] border border-[var(--border-hairline)] rounded-tl-sm"
                    }`}
                  >
                    {m.content}
                  </div>
                  <span className="mt-0.5 px-1 text-[10px] text-[var(--ink-subtle)] tabular-nums">
                    {formatMessageTime(m.createdAt)}
                  </span>
                </div>
              );
            })
          )}
          <div ref={threadEndRef} />
        </div>

        {/* Compose Bar */}
        <form
          onSubmit={sendMessage}
          className="flex items-center gap-1.5 pt-2 border-t border-[var(--border-hairline)]"
        >
          <input
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="پیام خود را بنویسید..."
            className="h-9 flex-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-subtle)] outline-none focus:border-[var(--accent)]"
          />
          <button
            type="submit"
            disabled={!draft.trim() || sending}
            title="ارسال پیام"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)] text-white hover:opacity-90 disabled:opacity-40 transition-opacity cursor-pointer"
          >
            <Send className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="relative">
        <Search
          className="absolute right-2.5 top-2.5 h-3.5 w-3.5 text-[var(--ink-muted)]"
          strokeWidth={1.75}
        />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="انتخاب عضو برای گفتگو..."
          className="h-8 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] pr-8 pl-2.5 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-subtle)] outline-none focus:border-[var(--accent)]"
        />
      </div>

      <div className="max-h-[280px] overflow-y-auto divide-y divide-[var(--border-hairline)]">
        {loadingList ? (
          <div className="py-8 text-center text-xs text-[var(--ink-muted)]">
            در حال بارگذاری...
          </div>
        ) : filteredConversations.length === 0 ? (
          <div className="py-8 text-center text-xs text-[var(--ink-muted)]">
            عضو دیگری برای گفتگو یافت نشد.
          </div>
        ) : (
          filteredConversations.map((c) => (
            <button
              key={c.peer.id}
              type="button"
              onClick={() => setActivePeerId(c.peer.id)}
              className="flex w-full items-center gap-2.5 rounded-xl px-2 py-2.5 text-right hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
            >
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                style={{ backgroundColor: c.peer.avatarColor }}
              >
                {c.peer.fullName.slice(0, 1)}
              </span>

              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--ink-primary)] truncate">
                    {c.peer.fullName}
                  </span>
                  {c.lastMessage && (
                    <span className="text-[10px] text-[var(--ink-subtle)] tabular-nums shrink-0">
                      {formatMessageTime(c.lastMessage.createdAt)}
                    </span>
                  )}
                </div>
                <div className="mt-0.5 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[var(--ink-muted)] truncate">
                    {c.lastMessage
                      ? `${c.lastMessage.fromMe ? "شما: " : ""}${c.lastMessage.content}`
                      : `@${c.peer.username} · شروع گفتگو`}
                  </span>
                  {c.unreadCount > 0 && (
                    <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--accent)] px-1 text-[10px] font-bold text-white tabular-nums shrink-0">
                      {toPersianDigits(c.unreadCount)}
                    </span>
                  )}
                </div>
              </div>
            </button>
          ))
        )}
      </div>
    </div>
  );
}
