"use client";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/modal";
import { useApp } from "@/components/providers/app-context";
import { Sparkles } from "lucide-react";
export function CommandPalette({
  open,
  onClose,
  onOpenAskAi,
}: {
  open: boolean;
  onClose: () => void;
  onOpenAskAi?: (text: string) => void;
  onOpenAiStudio: (goal?: string, bit?: string | null) => void;
}) {
  const { me } = useApp(),
    router = useRouter();
  const [q, set] = useState(""),
    [tasks, load] = useState<
      { id: string; title: string; eventTitle: string;eventId:string;assigneeId:string|null;roleId:string|null }[]
    >([]);
  useEffect(() => {
    if (open) {
      set("");
      fetch("/api/tasks")
        .then((r) => r.json())
        .then((d) => load(d.tasks ?? []))
        .catch(() => load([]));
    }
  }, [open]);
  const links = [
    ["درخواست‌ها", "/requests"],
    ["تقویم و جلسات", "/meetings"],
    ["تسک‌های من", "/tasks?mine=true"],
    ["اعضا و نقش‌ها", "/members"],
    ["داشبورد", "/dashboard"],
    ...(me?.circles ?? [])
      .filter((c) => ["event", "bit"].includes(c.kind))
      .map((c) => [c.title, (c.kind === "bit" ? "/bits/" : "/events/") + c.id]),
    ...tasks.filter(t=>t.assigneeId===me?.user.id||me?.circles.some(c=>c.id===t.eventId&&(c.permissions.canManageCircle||!!(t.roleId&&c.mentoredRoleIds.includes(t.roleId))))).map((t) => [
      t.title + " · " + t.eventTitle,
      "/tasks?focus=" + t.id,
    ]),
  ]
    .filter(([label]) => label.toLowerCase().includes(q.trim().toLowerCase()))
    .slice(0, 10);
  return (
    <Modal open={open} onClose={onClose} title="جست‌وجو و دستیار بیتوک">
      <div className="bk">
        <input
          autoFocus
          placeholder="نام تسک، بیت یا ایونت را بنویسید"
          value={q}
          onChange={(ev) => set(ev.target.value)}
          onKeyDown={(ev) => {
            if (ev.key === "Enter") {
              onClose();
              if (links.length) router.push(links[0][1]);
              else onOpenAskAi?.(q);
            }
          }}
        />
        <button
          className="primary"
          onClick={() => {
            onClose();
            onOpenAskAi?.(q);
          }}
        >
          <Sparkles size={16} />
          از AI بپرس
        </button>
        {links.map(([label, url]) => (
          <button
            className="line"
            key={url}
            onClick={() => {
              onClose();
              router.push(url);
            }}
          >
            {label}
          </button>
        ))}
      </div>
    </Modal>
  );
}
