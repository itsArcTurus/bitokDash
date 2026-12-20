"use client";

import React, { useCallback, useDeferredValue, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CalendarClock,
  CalendarPlus,
  Check,
  CheckCircle2,
  CheckSquare,
  FileBarChart2,
  Home,
  KeyRound,
  LayoutDashboard,
  Layers,
  Link2,
  MessageSquare,
  Moon,
  PlusCircle,
  Search,
  Settings,
  Sparkles,
  Sun,
  Tag,
  Trash2,
  UserCheck,
  Users,
  Wand2,
} from "lucide-react";
import { useApp } from "@/components/providers/app-context";
import { useTheme } from "@/components/providers/theme-provider";
import { useToast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import { JalaliDatePicker } from "@/components/ui/jalali-date-picker";
import { SearchableTaskSelect } from "@/components/ui/searchable-task-select";

interface QuickTask {
  id: string;
  title: string;
  eventId: string;
  eventTitle?: string;
  bitName?: string;
  status: "in_progress" | "unassigned" | "paused" | "completed" | "cancelled";
  assigneeId: string | null;
}

const V2_STATUS_SHORT: Record<QuickTask["status"], string> = {
  in_progress: "در حال انجام",
  unassigned: "بدون مسئول",
  paused: "متوقف",
  completed: "تکمیل‌شده",
  cancelled: "لغوشده",
};

interface PaletteItem {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  run: () => void | Promise<void>;
  quickAction?: {
    label: string;
    run: () => void | Promise<void>;
  };
}

function parseQuickTaskCommand(raw: string): string | null {
  const trimmed = raw.trim();
  const prefixes = [
    /^\/task\s+(.+)$/i,
    /^\/new\s+(.+)$/i,
    /^\+\s*(.+)$/,
    /^تسک\s+جدید\s*[:：]?\s+(.+)$/,
    /^ساخت\s+تسک\s*[:：]?\s+(.+)$/,
  ];
  for (const re of prefixes) {
    const match = trimmed.match(re);
    if (match?.[1]?.trim()) {
      return match[1].trim();
    }
  }
  return null;
}

export function CommandPalette({
  open,
  onClose,
  onOpenAiStudio,
  onOpenAskAi,
}: {
  open: boolean;
  onClose: () => void;
  onOpenAiStudio?: (prefillGoal?: string, prefillBitId?: string | null) => void;
  onOpenAskAi?: (initialMessage?: string) => void;
}) {
  const router = useRouter();
  const { me, switchAssociation } = useApp();
  const { theme, toggleTheme } = useTheme();
  const { showToast } = useToast();

  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [tasks, setTasks] = useState<QuickTask[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [aiRouting, setAiRouting] = useState(false);

  // Inline Quick Task Creation mode inside Command Palette
  const [mode, setMode] = useState<"command" | "quick-task">("command");
  const [newTitle, setNewTitle] = useState("");
  const [newBitId, setNewBitId] = useState("");
  const [newTagId, setNewTagId] = useState("");
  const [newPriority, setNewPriority] = useState<"low" | "normal" | "high">("normal");
  const [newAssigneeId, setNewAssigneeId] = useState("");
  const [newDeadline, setNewDeadline] = useState<string | null>(null);
  const [newPrereqId, setNewPrereqId] = useState("");
  const [creatingTask, setCreatingTask] = useState(false);

  const creatableBits = useMemo(() => {
    if (!me) return [];
    if (me.permissions.isSecretary) return me.bits;
    const coordSet = new Set(me.permissions.coordinatedBitIds);
    return me.bits.filter((b) => coordSet.has(b.id));
  }, [me]);

  const manageableEvents = useMemo(() => {
    if (!me) return [];
    return (me.circles ?? [])
      .filter(
        (c) =>
          (c.kind === "event" || c.kind === "workgroup") &&
          c.status === "active" &&
          c.permissions.canManageCircle
      )
      .map((c) => ({ id: c.id, name: c.title }));
  }, [me]);

  const canCreateEventTask = manageableEvents.length > 0;
  const canCreateStandalone = Boolean(me?.permissions.canManageStandaloneTasks);
  const canCreate = canCreateEventTask || canCreateStandalone;
  const canUseAi = Boolean(me?.permissions.canUseAi);
  const canViewTrash = Boolean(me?.permissions.canViewTrash);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActiveIdx(0);
    setMode("command");
    setNewTitle("");
    setNewTagId(manageableEvents[0]?.id ?? "");
    setNewPriority("normal");
    setNewAssigneeId("");
    setNewDeadline(null);
    setNewPrereqId("");
    setNewBitId(creatableBits[0]?.id ?? "");

    fetch("/api/tasks", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { tasks: [] }))
      .then((td) => {
        setTasks(td.tasks ?? []);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const notifyDataChanged = useCallback(() => {
    window.dispatchEvent(new Event("bitok:data-changed"));
    router.refresh();
  }, [router]);

  const createQuickTask = useCallback(
    async (opts: {
      title: string;
      bitId?: string;
      tagId?: string;
      priority?: "low" | "normal" | "high";
      assigneeId?: string | null;
      deadline?: string | null;
      prereqId?: string;
    }) => {
      const targetEventId = opts.tagId || (!canCreateStandalone ? manageableEvents[0]?.id : "");
      const bitId = opts.bitId || creatableBits[0]?.id;
      const title = opts.title.trim();
      if (!title || title.length < 2) {
        showToast("عنوان تسک باید حداقل ۲ کاراکتر باشد.", "error");
        return;
      }

      setCreatingTask(true);
      try {
        if (targetEventId) {
          const res = await fetch(`/api/circles/${encodeURIComponent(targetEventId)}/tasks`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              title,
              assigneeId: opts.assigneeId || null,
              dueAt: opts.deadline ?? null,
            }),
          });
          const d = await res.json().catch(() => ({}));
          if (!res.ok) {
            showToast(d.error || "ساخت تسک در رویداد ناموفق بود.", "error");
            return;
          }
          const evName = manageableEvents.find((e) => e.id === targetEventId)?.name ?? "رویداد";
          showToast(`تسک «${title}» در ${evName} ساخته شد.`, "success", {
            label: "مشاهده رویداد",
            href: `/events/${encodeURIComponent(targetEventId)}`,
          });
          notifyDataChanged();
          onClose();
          return;
        }

        if (!canCreateStandalone || (!bitId && !me?.permissions.isSecretary)) {
          showToast("شما مجوز ساخت تسک تکی در این محدوده ندارید.", "error");
          return;
        }

        const res = await fetch("/api/standalone-tasks", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title,
            bitId: bitId || null,
            assigneeId: opts.assigneeId || null,
            dueAt: opts.deadline ?? null,
          }),
        });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) {
          showToast(d.error || "ساخت تسک تکی ناموفق بود.", "error");
          return;
        }
        const bitName =
          creatableBits.find((b) => b.id === bitId)?.name ?? "انجمن";
        const createdId = d.id;
        showToast(`تسک تکی «${title}» در ${bitName} ساخته شد.`, "success", {
          label: "مشاهده تسک",
          href: createdId ? `/tasks?focus=${encodeURIComponent(createdId)}` : "/tasks",
        });
        notifyDataChanged();
        onClose();
      } finally {
        setCreatingTask(false);
      }
    },
    [
      canCreateStandalone,
      creatableBits,
      manageableEvents,
      me?.permissions.isSecretary,
      showToast,
      notifyDataChanged,
      onClose,
    ]
  );

  const completeTaskNow = useCallback(
    async (task: QuickTask) => {
      setBusyId(task.id);
      try {
        const res = await fetch(`/api/tasks/${encodeURIComponent(task.id)}/complete`, {
          method: "POST",
        });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) {
          showToast(d.error || "تکمیل تسک ناموفق بود.", "error");
          return;
        }
        setTasks((prev) =>
          prev.map((t) =>
            t.id === task.id ? { ...t, status: "completed" } : t
          )
        );
        showToast(`تسک «${task.title}» تکمیل شد.`, "success");
        notifyDataChanged();
      } finally {
        setBusyId(null);
      }
    },
    [showToast, notifyDataChanged]
  );

  const createQuickInviteLink = useCallback(async () => {
    setBusyId("quick-invite");
    try {
      const res = await fetch("/api/invites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.path) {
        showToast(d.error || "ساخت لینک دعوت ناموفق بود.", "error");
        return;
      }
      const url = `${window.location.origin}${d.path}`;
      try {
        await navigator.clipboard.writeText(url);
        showToast("لینک دعوت ساخته شد و در حافظه کپی شد.", "success");
      } catch {
        showToast("لینک دعوت ساخته شد (در صفحه تنظیمات قابل کپی است).", "success");
      }
      onClose();
    } finally {
      setBusyId(null);
    }
  }, [showToast, onClose]);

  const openQuickTaskForm = useCallback(
    (prefillTitle = "") => {
      setNewTitle(prefillTitle);
      setNewBitId((prev) => prev || creatableBits[0]?.id || "");
      setMode("quick-task");
    },
    [creatableBits]
  );

  const runAiCommand = useCallback(
    async (rawQuery: string) => {
      const trimmed = rawQuery.trim();
      if (trimmed.length < 2 || aiRouting) return;
      setAiRouting(true);
      try {
        const res = await fetch("/api/ai/command", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query: trimmed }),
        });
        const result = await res.json();
        if (!res.ok) {
          showToast(result.error || "تحلیل هوشمند ناموفق بود.", "error");
          return;
        }
        const missing = (result.data?.missingFields ?? []) as string[];
        if (result.intent === "ask_ai" || result.intent === "decompose_task") {
          onClose();
          onOpenAskAi?.(result.data?.question || trimmed);
          return;
        }
        if (result.intent === "create_project") {
          onClose();
          onOpenAiStudio?.(result.data?.goal || trimmed, result.data?.bitId ?? null);
          showToast(result.summary || "آماده ساخت پروژه با هوش مصنوعی", "info");
          return;
        }
        if (result.intent === "create_meeting") {
          onClose();
          const params = new URLSearchParams();
          params.set("new", "1");
          if (result.data?.title) params.set("title", result.data.title);
          if (result.data?.bitId) params.set("bitId", result.data.bitId);
          if (result.data?.location) params.set("location", result.data.location);
          router.push(`/meetings?${params.toString()}`);
          showToast(
            missing.length > 0
              ? `${result.summary} · لطفاً تکمیل کنید: ${missing.join("، ")}`
              : result.summary,
            "info"
          );
          return;
        }
        if (result.intent === "navigate" && result.data?.path) {
          onClose();
          router.push(result.data.path);
          return;
        }
        // Default: create_task
        setNewTitle(result.data?.title || trimmed);
        setNewBitId(result.data?.bitId || creatableBits[0]?.id || "");
        setNewPriority(result.data?.priority || "normal");
        setNewAssigneeId(result.data?.assigneeId || "");
        setMode("quick-task");
        if (missing.length > 0) {
          showToast(`لطفاً تکمیل کنید: ${missing.join("، ")}`, "info");
        }
      } finally {
        setAiRouting(false);
      }
    },
    [aiRouting, creatableBits, onClose, onOpenAiStudio, onOpenAskAi, router, showToast]
  );

  const items = useMemo<PaletteItem[]>(() => {
    const q = deferredQuery.trim();
    const qLower = q.toLowerCase();
    const list: PaletteItem[] = [];

    const parsedTaskTitle = canCreate ? parseQuickTaskCommand(q) : null;

    if (canUseAi && q.length >= 4) {
      list.push({
        id: "cmd-ai-router",
        group: "دستیار هوشمند",
        label: aiRouting ? "در حال تحلیل..." : `تحلیل و اجرا با AI: «${q}»`,
        icon: Sparkles,
        run: () => runAiCommand(q),
      });
    } else if (!canUseAi && onOpenAskAi && q.length >= 3) {
      list.push({
        id: "cmd-ask-ai-member",
        group: "دستیار هوشمند",
        label: `پرسش از AI دربارهٔ «${q}»`,
        icon: Sparkles,
        run: () => {
          onClose();
          onOpenAskAi(q);
        },
      });
    }

    // 1. Direct `+ ...` or `/task ...` -> opens clean 4-option quick-task card
    if (canCreate && parsedTaskTitle) {
      list.push({
        id: "cmd-instant-create-task",
        group: "ساخت تسک",
        label: `ساخت تسک «${parsedTaskTitle}» (تعیین بیت، رویداد و پیش‌نیاز)`,
        hint: "Enter",
        icon: PlusCircle,
        run: () => openQuickTaskForm(parsedTaskTitle),
        quickAction: {
          label: "ثبت فوری بدون جزئیات",
          run: () => createQuickTask({ title: parsedTaskTitle }),
        },
      });
    }

    // 2. Core operational actions
    if (canCreate) {
      list.push({
        id: "act-quick-task",
        group: "عملیات سریع",
        label: "ساخت تسک سریع (در خط فرمان)",
        hint: "یا تایپ + عنوان تسک",
        icon: PlusCircle,
        run: () => openQuickTaskForm(parsedTaskTitle ?? ""),
      });
    }

    if (canCreate && onOpenAiStudio && canUseAi) {
      list.push({
        id: "act-ai-studio",
        group: "عملیات سریع",
        label: "تولید تسک از هدف با هوش مصنوعی",
        hint: "استودیو AI",
        icon: Wand2,
        run: () => {
          onClose();
          onOpenAiStudio();
        },
      });
    }

    if (me?.permissions.canCreateAnyMeeting) {
      list.push({
        id: "act-new-meeting",
        group: "عملیات سریع",
        label: "تنظیم جلسه داخلی جدید",
        hint: "جلسات و تقویم",
        icon: CalendarPlus,
        run: () => {
          onClose();
          router.push("/meetings?new=1");
        },
      });
    }

    if (me?.permissions.canManageInvites) {
      list.push({
        id: "act-quick-invite",
        group: "عملیات سریع",
        label: "ساخت و کپی لینک دعوت فوری",
        hint: "کپی در حافظه",
        icon: Link2,
        run: createQuickInviteLink,
      });
    }

    list.push({
      id: "act-my-tasks",
      group: "عملیات سریع",
      label: "رفتن به تسک‌های من",
      hint: "فیلتر فوری",
      icon: UserCheck,
      run: () => {
        onClose();
        router.push("/tasks?mine=true");
      },
    });

    list.push({
      id: "act-theme",
      group: "عملیات سریع",
      label:
        theme === "dark" ? "تغییر تم به حالت روشن" : "تغییر تم به حالت تاریک",
      hint: "ظاهر",
      icon: theme === "dark" ? Sun : Moon,
      run: () => {
        toggleTheme();
        onClose();
      },
    });

    if (me?.permissions.isSecretary) {
      list.push({
        id: "act-ai-key",
        group: "عملیات سریع",
        label: "تنظیم کلید API هوش مصنوعی",
        hint: "تنظیمات",
        icon: KeyRound,
        run: () => {
          onClose();
          router.push("/settings#ai-settings");
        },
      });
      list.push({
        id: "act-assoc-info",
        group: "عملیات سریع",
        label: "ویرایش اطلاعات انجمن",
        hint: "تنظیمات",
        icon: Building2,
        run: () => {
          onClose();
          router.push("/settings#association-info");
        },
      });
    }

    // 3. Switch association if user has multiple
    if (me && me.associations.length > 1) {
      me.associations
        .filter((a) => a.id !== me.association.id)
        .forEach((a) => {
          list.push({
            id: `switch-assoc-${a.id}`,
            group: "تغییر انجمن",
            label: `ورود به فضای ${a.name}`,
            hint: a.role === "secretary" ? "دبیر" : "عضو",
            icon: Building2,
            run: async () => {
              await switchAssociation(a.id);
              onClose();
            },
          });
        });
    }

    // 4. Matching Tasks with one-click Complete action!
    tasks
      .filter(
        (t) =>
          !qLower ||
          t.title.toLowerCase().includes(qLower) ||
          (t.eventTitle ?? t.bitName ?? "").toLowerCase().includes(qLower)
      )
      .slice(0, qLower ? 8 : 4)
      .forEach((t) => {
        const circleEntry = me?.circles.find((c) => c.id === t.eventId);
        const canQuickComplete =
          t.status !== "completed" &&
          t.status !== "cancelled" &&
          Boolean(t.assigneeId) &&
          (Boolean(circleEntry?.permissions.canManageCircle) ||
            t.assigneeId === me?.user.id);

        list.push({
          id: `task-${t.id}`,
          group: "تسک‌های رویداد",
          label: t.title,
          hint: `${t.eventTitle ?? t.bitName ?? "رویداد"} · ${V2_STATUS_SHORT[t.status]}`,
          icon:
            t.status === "paused"
              ? AlertTriangle
              : t.status === "completed"
                ? CheckCircle2
                : CheckSquare,
          run: () => {
            onClose();
            router.push(`/events/${encodeURIComponent(t.eventId)}`);
          },
          quickAction: canQuickComplete
            ? {
                label: "تکمیل",
                run: () => completeTaskNow(t),
              }
            : undefined,
        });
      });

    // 5. Direct Message a Member
    (me?.members ?? [])
      .filter(
        (m) =>
          m.id !== me?.user.id &&
          (!qLower ||
            m.fullName.toLowerCase().includes(qLower) ||
            m.username.toLowerCase().includes(qLower))
      )
      .slice(0, qLower ? 5 : 2)
      .forEach((m) => {
        list.push({
          id: `msg-member-${m.id}`,
          group: "پیام‌رسان",
          label: `ارسال پیام به ${m.fullName}`,
          hint: `@${m.username}`,
          icon: MessageSquare,
          run: () => {
            onClose();
            window.dispatchEvent(
              new CustomEvent("bitok:open-chat", { detail: { peerId: m.id } })
            );
          },
        });
      });

    // 6. Matching Accessible Bits
    (me?.bits ?? [])
      .filter((b) => {
        if (qLower && !b.name.toLowerCase().includes(qLower)) return false;
        if (me?.permissions.isSecretary) return true;
        const bitCircle = me?.circles.find((c) => c.id === b.id);
        const hasChildEvent = me?.circles.some(
          (c) => c.parentId === b.id && c.permissions.canView
        );
        return Boolean(bitCircle?.permissions.canView || hasChildEvent);
      })
      .slice(0, 5)
      .forEach((b) => {
        list.push({
          id: `bit-${b.id}`,
          group: "بیت‌ها",
          label: `بیت ${b.name}`,
          hint: "مشاهده تیم و جزئیات",
          icon: Layers,
          run: () => {
            onClose();
            router.push(`/bits/${b.slug}`);
          },
        });
      });

    // 7. Pages
    const pages = [
      { href: "/", label: "خانه (برنامه امروز و رویدادها)", icon: Home },
      { href: "/dashboard", label: "داشبورد تحلیلی", icon: LayoutDashboard },
      { href: "/meetings", label: "جلسات داخلی و تقویم شمسی", icon: CalendarClock },
      { href: "/events", label: "فهرست رویدادها و کارگروه‌ها", icon: Layers },
      { href: "/tags", label: "نقش‌ها و منتورها", icon: Tag },
      {
        href: "/tasks",
        label: "فهرست تسک‌های تکی",
        icon: CheckSquare,
      },
      { href: "/members", label: "لیست اعضای انجمن", icon: Users },
      { href: "/bits", label: "بیت‌ها و تیم‌های تخصصی", icon: Layers },
      {
        href: "/reports",
        label: "گزارش‌ها و تاریخچه تغییرات",
        icon: FileBarChart2,
      },
      ...(canViewTrash
        ? [{ href: "/trash", label: "حذف‌شده‌ها و بازیابی", icon: Trash2 }]
        : []),
      {
        href: "/settings",
        label: "تنظیمات و پروفایل",
        icon: Settings,
      },
    ];
    pages.forEach((p) => {
      list.push({
        id: `page-${p.href}`,
        group: "صفحات",
        label: p.label,
        icon: p.icon,
        run: () => {
          onClose();
          router.push(p.href);
        },
      });
    });

    if (!qLower) return list.slice(0, 12);

    if (parsedTaskTitle) {
      return list.filter(
        (item) =>
          item.id === "cmd-instant-create-task" ||
          item.id === "act-quick-task"
      );
    }

    const filtered = list.filter(
      (item) =>
        item.label.toLowerCase().includes(qLower) ||
        (item.hint ?? "").toLowerCase().includes(qLower) ||
        item.group.toLowerCase().includes(qLower)
    );

    // Always allow creating a task directly from any typed query!
    if (canCreate && q.length >= 2) {
      filtered.push({
        id: "cmd-create-from-query",
        group: "ساخت سریع",
        label: `ساخت تسک جدید با عنوان «${q}»`,
        hint: creatableBits[0]?.name ?? "",
        icon: PlusCircle,
        run: () => createQuickTask({ title: q }),
        quickAction: {
          label: "تنظیم جزئیات",
          run: () => openQuickTaskForm(q),
        },
      });
    }

    return filtered;
  }, [
    deferredQuery,
    tasks,
    me,
    theme,
    canCreate,
    creatableBits,
    canUseAi,
    canViewTrash,
    aiRouting,
    onClose,
    onOpenAiStudio,
    onOpenAskAi,
    router,
    toggleTheme,
    switchAssociation,
    createQuickTask,
    openQuickTaskForm,
    runAiCommand,
    completeTaskNow,
    createQuickInviteLink,
  ]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx((i) => (items.length ? (i + 1) % items.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) =>
        items.length ? (i - 1 + items.length) % items.length : 0
      );
    } else if (e.key === "Enter" && items[activeIdx]) {
      e.preventDefault();
      items[activeIdx].run();
    } else if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 pointer-events-auto">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/40"
          />

          {/* Bottom-Anchored Operational Command Bar */}
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="خط فرمان و عملیات سریع"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.14, ease: "easeOut" }}
            className="fixed bottom-20 left-1/2 -translate-x-1/2 z-10 w-[min(94vw,660px)] rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden"
          >
            {mode === "quick-task" ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  createQuickTask({
                    title: newTitle,
                    bitId: newBitId,
                    tagId: newTagId,
                    priority: newPriority,
                    assigneeId: newAssigneeId || null,
                    deadline: newDeadline,
                    prereqId: newPrereqId,
                  });
                }}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    e.preventDefault();
                    setMode("command");
                  }
                }}
                className="p-4 space-y-3"
              >
                <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-2.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-[var(--ink-primary)]">
                    <PlusCircle className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.75} />
                    <span>ساخت تسک سریع از خط فرمان</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMode("command")}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] cursor-pointer"
                  >
                    <ArrowRight className="h-3.5 w-3.5" />
                    <span>بازگشت به فرمان‌ها</span>
                  </button>
                </div>

                <div>
                  <input
                    autoFocus
                    required
                    minLength={2}
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="عنوان تسک جدید را بنویسید و Enter بزنید..."
                    className="h-10 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-subtle)] outline-none focus:border-[var(--accent)]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <select
                    aria-label="انتخاب بیت"
                    value={newBitId}
                    onChange={(e) => setNewBitId(e.target.value)}
                    className="h-9 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--ink-primary)] outline-none focus:border-[var(--accent)]"
                  >
                    {creatableBits.map((b) => (
                      <option key={b.id} value={b.id}>
                        بیت: {b.name}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="انتخاب رویداد"
                    value={newTagId}
                    onChange={(e) => {
                      setNewTagId(e.target.value);
                      setNewPrereqId("");
                    }}
                    className="h-9 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--ink-primary)] outline-none focus:border-[var(--accent)]"
                  >
                    {canCreateStandalone && (
                      <option value="">رویداد: بدون رویداد (تسک تکی)</option>
                    )}
                    {manageableEvents.map((tg) => (
                      <option key={tg.id} value={tg.id}>
                        رویداد: {tg.name}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="مسئول تسک"
                    value={newAssigneeId}
                    onChange={(e) => setNewAssigneeId(e.target.value)}
                    className="h-9 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--ink-primary)] outline-none focus:border-[var(--accent)]"
                  >
                    <option value="">مسئول: بدون مسئول</option>
                    {(me?.members ?? []).map((m) => (
                      <option key={m.id} value={m.id}>
                        مسئول: {m.fullName}
                      </option>
                    ))}
                  </select>

                  <div className="flex items-center gap-2">
                    <select
                      aria-label="اولویت"
                      value={newPriority}
                      onChange={(e) =>
                        setNewPriority(e.target.value as "low" | "normal" | "high")
                      }
                      className="h-9 flex-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--ink-primary)] outline-none focus:border-[var(--accent)]"
                    >
                      <option value="normal">اولویت: عادی</option>
                      <option value="high">اولویت: فوری</option>
                      <option value="low">اولویت: کم</option>
                    </select>

                    <JalaliDatePicker
                      value={newDeadline}
                      onChange={setNewDeadline}
                      compact
                    />
                  </div>
                </div>

                <div>
                  <SearchableTaskSelect
                    ariaLabel="پیش‌نیاز تسک"
                    placeholder="پیش‌نیاز (اختیاری): جستجو و انتخاب تسک..."
                    value={newPrereqId}
                    onChange={setNewPrereqId}
                    tasks={tasks
                      .filter((t) => !newTagId || t.eventId === newTagId)
                      .map((t) => ({ id: t.id, title: t.title, bitName: t.eventTitle ?? t.bitName ?? "" }))}
                  />
                </div>

                <div className="flex items-center justify-end pt-1">
                  <Button type="submit" size="sm" loading={creatingTask}>
                    <Check className="h-3.5 w-3.5" />
                    <span>ثبت تسک</span>
                  </Button>
                </div>
              </form>
            ) : (
              <>
                <div className="max-h-[55vh] overflow-y-auto p-2 space-y-1">
                  {items.length === 0 ? (
                    <div className="py-8 text-center text-xs text-[var(--ink-muted)]">
                      نتیجه‌ای برای «{query}» پیدا نشد.
                    </div>
                  ) : (
                    items.map((item, idx) => {
                      const selected = idx === activeIdx;
                      return (
                        <div
                          key={item.id}
                          onMouseEnter={() => setActiveIdx(idx)}
                          className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-right text-xs transition-colors ${
                            selected
                              ? "bg-[var(--accent-soft)] text-[var(--ink-primary)]"
                              : "text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
                          }`}
                        >
                          <button
                            type="button"
                            disabled={creatingTask || busyId === item.id}
                            onClick={() => item.run()}
                            className="flex flex-1 items-center gap-2.5 min-w-0 text-right cursor-pointer"
                          >
                            <item.icon
                              className={`h-4 w-4 shrink-0 ${
                                selected
                                  ? "text-[var(--accent)]"
                                  : "text-[var(--ink-muted)]"
                              }`}
                              strokeWidth={1.75}
                            />
                            <span className="font-medium truncate">
                              {item.label}
                            </span>
                          </button>

                          <div className="flex items-center gap-1.5 shrink-0 text-[11px] text-[var(--ink-muted)]">
                            {item.quickAction && (
                              <button
                                type="button"
                                disabled={busyId === item.id}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  item.quickAction?.run();
                                }}
                                className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent)] hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] transition-colors cursor-pointer"
                              >
                                {item.quickAction.label}
                              </button>
                            )}
                            {item.hint && (
                              <span className="hidden sm:inline">{item.hint}</span>
                            )}
                            <span className="rounded bg-[var(--bg-recessed)] px-1.5 py-0.5 text-[10px]">
                              {item.group}
                            </span>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                <div className="flex items-center gap-2.5 border-t border-[var(--border-hairline)] bg-[var(--bg-recessed)]/60 px-4 py-3">
                  <Sparkles
                    className="h-4 w-4 text-[var(--accent)] shrink-0"
                    strokeWidth={1.75}
                  />
                  <Search
                    className="h-4 w-4 text-[var(--ink-muted)] shrink-0"
                    strokeWidth={1.75}
                  />
                  <input
                    autoFocus
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder={
                      canCreate
                        ? "فرمان، جستجو یا تایپ «+ عنوان تسک» برای ساخت فوری..."
                        : "جستجوی تسک، اعضا (برای پیام)، بیت یا عملیات سریع..."
                    }
                    className="flex-1 bg-transparent text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-subtle)] outline-none"
                  />
                  <kbd className="rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] text-[var(--ink-muted)]">
                    ↑↓ Enter
                  </kbd>
                </div>
              </>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
