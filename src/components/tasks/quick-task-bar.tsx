"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Plus, SlidersHorizontal } from "lucide-react";
import { useApp } from "@/components/providers/app-context";
import { useToast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import { JalaliDatePicker } from "@/components/ui/jalali-date-picker";
import type { TaskPriority } from "@/lib/constants";

export interface V2ManageableEventOption {
  id: string;
  title: string;
  canManageCircle: boolean;
  mentoredRoleIds: string[];
}

interface CircleMemberOption {
  userId: string;
  fullName: string;
}

interface CircleRoleOption {
  id: string;
  title: string;
  mentorId: string | null;
}

export function QuickTaskBar({
  tags,
  v2Events,
  onCreated,
}: {
  tags: Array<{ id: string; name: string }>;
  v2Events?: V2ManageableEventOption[];
  onCreated: () => Promise<void> | void;
}) {
  const { me, selectedTermId } = useApp();
  const { showToast } = useToast();

  const isV2 = Array.isArray(v2Events);
  const isSecretary = Boolean(me?.permissions.isSecretary);
  const coordinatedBitIds = me?.permissions.coordinatedBitIds;

  const manageableBits = useMemo(() => {
    const allBits = me?.bits ?? [];
    return allBits.filter(
      (b) => isSecretary || coordinatedBitIds?.includes(b.id)
    );
  }, [me?.bits, isSecretary, coordinatedBitIds]);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [bitId, setBitId] = useState("");
  const [eventId, setEventId] = useState("");
  const [roleId, setRoleId] = useState("");
  const [assigneeId, setAssigneeId] = useState("");
  const [priority, setPriority] = useState<TaskPriority>("normal");
  const [deadline, setDeadline] = useState<string | null>(null);
  const [tagId, setTagId] = useState("");
  const [showOptions, setShowOptions] = useState(false);
  const [saving, setSaving] = useState(false);

  const [circleMembers, setCircleMembers] = useState<CircleMemberOption[]>([]);
  const [circleRoles, setCircleRoles] = useState<CircleRoleOption[]>([]);

  useEffect(() => {
    if (!isV2 && !bitId && manageableBits.length > 0) {
      setBitId(manageableBits[0].id);
    }
  }, [isV2, bitId, manageableBits]);

  useEffect(() => {
    if (!isV2) return;
    if (v2Events.length === 0) {
      setEventId("");
      return;
    }
    if (!eventId || !v2Events.some((ev) => ev.id === eventId)) {
      setEventId(v2Events[0].id);
    }
  }, [isV2, v2Events, eventId]);

  useEffect(() => {
    if (!isV2 || !eventId) {
      setCircleMembers([]);
      setCircleRoles([]);
      return;
    }
    let cancelled = false;
    fetch(`/api/circles/${encodeURIComponent(eventId)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (cancelled || !d) return;
        const rawMembers: Array<{ userId: string; fullName: string; leftAt?: string | null }> =
          Array.isArray(d.members) ? d.members : [];
        const activeMembers = rawMembers
          .filter((m) => !m.leftAt)
          .map((m) => ({ userId: m.userId, fullName: m.fullName }));
        if (d.circle?.ownerId && !activeMembers.some((m) => m.userId === d.circle.ownerId)) {
          const ownerUser = me?.members.find((u) => u.id === d.circle.ownerId);
          activeMembers.unshift({
            userId: d.circle.ownerId,
            fullName: ownerUser?.fullName ?? "مسئول رویداد",
          });
        }
        setCircleMembers(activeMembers);
        const rolesList: CircleRoleOption[] = Array.isArray(d.roles) ? d.roles : [];
        setCircleRoles(rolesList);
        const selectedEv = v2Events?.find((ev) => ev.id === eventId);
        if (selectedEv && !selectedEv.canManageCircle && selectedEv.mentoredRoleIds.length > 0) {
          setRoleId(selectedEv.mentoredRoleIds[0]);
        } else {
          setRoleId("");
        }
        setAssigneeId("");
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isV2, eventId, v2Events, me?.members]);

  if (isV2) {
    if (v2Events.length === 0) return null;
  } else {
    if (manageableBits.length === 0) return null;
    const activeTerm = me?.terms.find((t) => t.id === selectedTermId);
    if (activeTerm && !activeTerm.isActive) return null;
  }

  const selectedV2Event = isV2 ? v2Events.find((ev) => ev.id === eventId) : undefined;
  const selectableRoles = isV2 && selectedV2Event && !selectedV2Event.canManageCircle
    ? circleRoles.filter((r) => selectedV2Event.mentoredRoleIds.includes(r.id))
    : circleRoles;

  const hasExtras = Boolean(
    assigneeId || deadline || (isV2 ? roleId || description : priority !== "normal" || tagId)
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    if (isV2 && !eventId) {
      showToast("انتخاب رویداد یا کارگروه الزامی است.", "error");
      return;
    }
    if (!isV2 && !bitId) return;

    setSaving(true);
    try {
      const res = isV2
        ? await fetch(`/api/circles/${encodeURIComponent(eventId)}/tasks`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              title: title.trim(),
              description: description.trim(),
              roleId: roleId || null,
              assigneeId: assigneeId || null,
              dueAt: deadline,
            }),
          })
        : await fetch("/api/tasks", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              title: title.trim(),
              bitId,
              termId: selectedTermId,
              assigneeId: assigneeId || null,
              priority,
              deadline,
              tagIds: tagId ? [tagId] : [],
            }),
          });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "ساخت تسک ناموفق بود.", "error");
        return;
      }
      setTitle("");
      setDescription("");
      setDeadline(null);
      const createdId = data.task?.id ?? data.id;
      showToast("تسک در رویداد ثبت شد.", "success", {
        label: "مشاهده تسک",
        href: createdId ? `/tasks?focus=${encodeURIComponent(createdId)}` : "/tasks",
      });
      await onCreated();
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5 space-y-2"
    >
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={
            isV2
              ? "+ تسک جدید در رویداد: عنوان را بنویسید و Enter بزنید..."
              : "+ تسک تکی سریع: عنوان را بنویسید و Enter بزنید..."
          }
          className="h-9 flex-1 min-w-[200px] rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] px-3 text-xs font-medium text-[var(--ink-primary)] placeholder:text-[var(--ink-subtle)] outline-none focus:border-[var(--accent)]"
        />

        {isV2 ? (
          <select
            aria-label="رویداد یا کارگروه"
            required
            value={eventId}
            onChange={(e) => setEventId(e.target.value)}
            className="h-9 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs outline-none max-w-[210px]"
          >
            {v2Events.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.title}
              </option>
            ))}
          </select>
        ) : (
          <select
            aria-label="بیت"
            value={bitId}
            onChange={(e) => setBitId(e.target.value)}
            className="h-9 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs outline-none"
          >
            {manageableBits.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        )}

        <button
          type="button"
          onClick={() => setShowOptions((v) => !v)}
          className={`inline-flex items-center gap-1.5 h-9 rounded-lg border px-2.5 text-xs cursor-pointer transition-colors ${
            showOptions || hasExtras
              ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-medium"
              : "border-[var(--border-hairline)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
          }`}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.75} />
          <span>جزئیات</span>
        </button>

        <Button
          type="submit"
          size="sm"
          loading={saving}
          disabled={!title.trim() || (isV2 && !eventId)}
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={2} />
          <span>ثبت تسک</span>
        </Button>
      </div>

      {showOptions && (
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border-hairline)]">
          <select
            aria-label="مسئول"
            value={assigneeId}
            onChange={(e) => setAssigneeId(e.target.value)}
            className="h-8 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs outline-none"
          >
            <option value="">مسئول: بدون مسئول</option>
            {(isV2
              ? circleMembers.map((m) => ({ id: m.userId, fullName: m.fullName }))
              : me?.members ?? []
            ).map((m) => (
              <option key={m.id} value={m.id}>
                {m.fullName}
              </option>
            ))}
          </select>

          {isV2 ? (
            <>
              <select
                aria-label="نقش کاری"
                value={roleId}
                onChange={(e) => setRoleId(e.target.value)}
                className="h-8 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs outline-none max-w-[190px]"
              >
                {(selectedV2Event?.canManageCircle ?? true) && (
                  <option value="">بدون نقش کاری</option>
                )}
                {selectableRoles.map((r) => (
                  <option key={r.id} value={r.id}>
                    نقش: {r.title}
                  </option>
                ))}
              </select>

              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="توضیح کوتاه (اختیاری)..."
                className="h-8 min-w-[160px] flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs outline-none"
              />
            </>
          ) : (
            <>
              <select
                aria-label="اولویت"
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="h-8 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs outline-none"
              >
                <option value="normal">اولویت عادی</option>
                <option value="high">اولویت زیاد</option>
                <option value="low">اولویت کم</option>
              </select>

              {tags.length > 0 && (
                <select
                  aria-label="رویداد مرتبط"
                  value={tagId}
                  onChange={(e) => setTagId(e.target.value)}
                  className="h-8 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs outline-none max-w-[160px]"
                >
                  <option value="">بدون رویداد</option>
                  {tags.map((tg) => (
                    <option key={tg.id} value={tg.id}>
                      {tg.name}
                    </option>
                  ))}
                </select>
              )}
            </>
          )}

          <JalaliDatePicker value={deadline} onChange={setDeadline} compact />
        </div>
      )}
    </form>
  );
}
