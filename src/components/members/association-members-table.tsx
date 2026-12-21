"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Check, MessageSquare, Search, Users, X } from "lucide-react";
import { useApp } from "@/components/providers/app-context";
import { useToast } from "@/components/ui/toast";
import { formatJalali, toPersianDigits } from "@/lib/jalali";

export interface AssociationMemberRow {
  id: string;
  username: string;
  fullName: string;
  avatarColor: string;
  associationRole: "secretary" | "core_member" | "member";
  isCoreMember: boolean;
  joinedAt: string;
  bitRoles: Array<{
    bitId: string;
    bitName: string;
    bitSlug: string;
    bitColor: string;
    role: "coordinator" | "member" | "mentor";
  }>;
  roleTags?: Array<{
    id: string;
    label: string;
    kind: "secretary" | "head" | "coordinator" | "mentor" | "member" | "association";
    color: string;
  }>;
}

const BIT_ROLE_LABELS: Record<"coordinator" | "member" | "mentor", string> = {
  coordinator: "Coordinator",
  mentor: "Mentor",
  member: "عضو",
};

function formatJoinedDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  const datePart = formatJalali(date, "long");
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${datePart}، ${toPersianDigits(`${hh}:${mm}`)}`;
}

export function AssociationMembersTable() {
  const { me, refreshMe } = useApp();
  const { showToast } = useToast();
  const [members, setMembers] = useState<AssociationMemberRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [manageableRoles, setManageableRoles] = useState<Array<{ id: string; title: string; circleId: string; circleTitle: string; canManageCircle: boolean }>>([]);

  const isSecretary = Boolean(me?.permissions.isSecretary);

  const loadMembers = useCallback(async () => {
    try {
      const res = await fetch("/api/members", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setMembers(data.members ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMembers();
    fetch("/api/roles").then((response) => response.ok ? response.json() : null)
      .then((data) => setManageableRoles((data?.roles ?? []).filter((role: { canManageCircle: boolean }) => role.canManageCircle)))
      .catch(() => {});
  }, [loadMembers, me?.association.id]);

  const updateCoreRole = async (member: AssociationMemberRow) => {
    setBusyId(member.id);
    try {
      const response = await fetch(`/api/members/${encodeURIComponent(member.id)}/core-role`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isCoreMember: !member.isCoreMember }),
      });
      const result = await response.json();
      if (!response.ok) return showToast(result.error || "تغییر نقش انجام نشد.", "error");
      await Promise.all([loadMembers(), refreshMe()]);
      showToast("عضویت حلقهٔ اصلی به‌روزرسانی شد.", "success");
    } finally { setBusyId(null); }
  };

  const assignScopedRole = async (userId: string, value: string) => {
    const [kind, id] = value.split(":");
    if (!kind || !id) return;
    setBusyId(userId);
    try {
      const url = kind === "owner" ? `/api/circles/${encodeURIComponent(id)}/owner` :
        `/api/members/${encodeURIComponent(userId)}/assign-role`;
      const response = await fetch(url, { method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(kind === "owner" ? { nextOwnerId: userId } : { roleId: id, kind }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "تغییر نقش انجام نشد.");
      await Promise.all([loadMembers(), refreshMe()]);
      showToast("نقش عضو ثبت شد.", "success");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "تغییر نقش انجام نشد.", "error");
    } finally { setBusyId(null); }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return members;
    return members.filter(
      (m) =>
        m.fullName.toLowerCase().includes(q) ||
        m.username.toLowerCase().includes(q) ||
        m.bitRoles.some((b) => b.bitName.toLowerCase().includes(q)) ||
        (m.roleTags ?? []).some((t) => t.label.toLowerCase().includes(q))
    );
  }, [members, search]);

  const updateRole = async (userId:string, circleId:string) => {
    const target = me?.circles.find(c=>c.id === circleId);
    if (!target || target.ownerId === userId || !window.confirm(
      "با این تغییر، مسئول فعلی «" + target.title + "» جایگزین می‌شود. ادامه می‌دهید؟")) return;
    setBusyId(userId);
    try {
      const res = await fetch("/api/circles/"+encodeURIComponent(circleId)+"/owner",{
        method:"POST", headers:{"Content-Type":"application/json"},body:JSON.stringify({nextOwnerId:userId})
      });
      if(!res.ok) return showToast((await res.json()).error || "تغییر مسئول انجام نشد.","error");
      await Promise.all([loadMembers(),refreshMe()]);
      showToast("مسئول جدید ثبت شد.","success");
    } finally {setBusyId(null)}
  };

  const saveEditName = async (userId: string) => {
    const trimmed = editName.trim();
    if (trimmed.length < 2) {
      showToast("نام باید حداقل ۲ کاراکتر باشد.", "error");
      return;
    }
    setBusyId(userId);
    try {
      const res = await fetch(`/api/users/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "ویرایش نام ناموفق بود.", "error");
        return;
      }
      setMembers((prev) =>
        prev.map((m) => (m.id === userId ? { ...m, fullName: trimmed } : m))
      );
      setEditingId(null);
      showToast("نام عضو با موفقیت ویرایش شد.", "success");
      refreshMe();
    } finally {
      setBusyId(null);
    }
  };

  const removeMember = async (member: AssociationMemberRow) => {
    if (
      !window.confirm(
        `آیا مطمئن هستید می‌خواهید «${member.fullName}» (@${member.username}) را از انجمن حذف کنید؟`
      )
    ) {
      return;
    }
    setBusyId(member.id);
    try {
      const res = await fetch(`/api/circles/${me?.association.id}/members/${member.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "حذف عضو ناموفق بود.", "error");
        return;
      }
      setMembers((prev) => prev.filter((m) => m.id !== member.id));
      showToast(`«${member.fullName}» از انجمن حذف شد.`, "success");
      refreshMe();
    } finally {
      setBusyId(null);
    }
  };

  const openChatWith = (peerId: string) => {
    window.dispatchEvent(
      new CustomEvent("bitok:open-chat", { detail: { peerId } })
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-[var(--ink-muted)]">
          <Users className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.75} />
          <span>
            تعداد کل اعضا:{" "}
            <strong className="text-[var(--ink-primary)] tabular-nums">
              {toPersianDigits(members.length)}
            </strong>
          </span>
        </div>

        <div className="relative w-full sm:w-64">
          <Search
            className="absolute right-3 top-2.5 h-3.5 w-3.5 text-[var(--ink-muted)]"
            strokeWidth={1.75}
          />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جستجوی نام، نام کاربری یا بیت..."
            className="h-9 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] pr-8 pl-3 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-subtle)] outline-none focus:border-[var(--accent)]"
          />
        </div>
      </div>

      <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-right border-collapse">
            <thead>
              <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-recessed)]/60 text-[11px] font-semibold text-[var(--ink-muted)]">
                <th className="py-3 px-4">نام</th>
                <th className="py-3 px-4 w-48">نقش در انجمن</th>
                <th className="py-3 px-4">بیت‌ها</th>
                <th className="py-3 px-4 w-44">تاریخ پیوستن</th>
                <th className="py-3 px-4 text-left w-56">عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)] text-xs">
              {loading ? (
                <tr>
                  <td
                    colSpan={5}
                    className="py-10 text-center text-[var(--ink-muted)]"
                  >
                    در حال بارگذاری اعضای انجمن...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="py-10 text-center text-[var(--ink-muted)]"
                  >
                    عضوی با این مشخصات پیدا نشد.
                  </td>
                </tr>
              ) : (
                filtered.map((m) => {
                  const isSelf = me?.user.id === m.id;
                  const isEditing = editingId === m.id;
                  const isBusy = busyId === m.id;

                  return (
                    <tr
                      key={m.id}
                      className="hover:bg-[var(--bg-hover)]/60 transition-colors"
                    >
                      {/* Name + Avatar + @username */}
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <span
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white shadow-xs"
                            style={{ backgroundColor: m.avatarColor }}
                          >
                            {m.fullName.slice(0, 1)}
                          </span>
                          <div className="min-w-0">
                            {isEditing ? (
                              <div className="flex items-center gap-1.5">
                                <input
                                  autoFocus
                                  value={editName}
                                  onChange={(e) => setEditName(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") saveEditName(m.id);
                                    if (e.key === "Escape") setEditingId(null);
                                  }}
                                  className="h-7 w-40 rounded-lg border border-[var(--accent)] bg-[var(--bg-canvas)] px-2 text-xs text-[var(--ink-primary)] outline-none"
                                />
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => saveEditName(m.id)}
                                  title="ذخیره"
                                  className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-500 hover:bg-emerald-500/25 cursor-pointer"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingId(null)}
                                  title="انصراف"
                                  className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--bg-recessed)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            ) : (
                              <div className="font-bold text-[var(--ink-primary)] truncate">
                                {m.fullName}
                              </div>
                            )}
                            <div
                              dir="ltr"
                              className="text-[11px] text-[var(--ink-muted)] font-mono text-right"
                            >
                              @{m.username}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Association Role */}
                      <td className="py-3 px-4">
                        {isSecretary ? (
                          <select
                            aria-label={`نقش ${m.fullName}`}
                            disabled={isBusy}
                            value=""
                            onChange={e=>void updateRole(m.id,e.target.value)}
                            className="h-9 w-40 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs font-medium text-[var(--ink-primary)] outline-none focus:border-[var(--accent)] cursor-pointer disabled:opacity-50"
                          >
                            <option value="" disabled>{m.associationRole==="secretary"?"دبیر انجمن":m.associationRole==="core_member"?"عضو حلقه اصلی":"عضو عادی"}</option>
                            {me?.circles.filter(c=>(c.kind==="bit" || c.kind==="association") && c.ownerId!==m.id).map(c=>
                              <option key={c.id} value={c.id}>{c.kind==="association"?"انتقال دبیری":"انتقال مسئولیت "+c.title}</option>)}
                          </select>
                        ) : (
                          <span className="inline-flex items-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-recessed)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)]">
                            {m.associationRole === "secretary"
                              ? "دبیر انجمن"
                              : m.associationRole === "core_member"
                                ? "عضو حلقه اصلی"
                                : "عضو عادی"}
                          </span>
                        )}
                        {isSecretary && m.associationRole !== "secretary" && (
                          <button type="button" disabled={isBusy} onClick={() => void updateCoreRole(m)}
                            className="mt-1 block text-xs text-[var(--accent)] hover:underline">
                            {m.isCoreMember ? "لغو عضویت حلقهٔ اصلی" : "افزودن به حلقهٔ اصلی"}
                          </button>
                        )}
                      </td>

                      {/* Roles & Tags */}
                      <td className="py-3 px-4">
                        {me?.circles.some(circle => circle.permissions.canManageCircle) && (
                          <select aria-label={`واگذاری نقش به ${m.fullName}`} value="" disabled={isBusy}
                            onChange={(event) => void assignScopedRole(m.id, event.target.value)}
                            className="mb-2 block max-w-48 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-1 text-xs">
                            <option value="">واگذاری سریع نقش...</option>
                            {me.circles.filter(circle => circle.kind === "event" && circle.status === "active" && circle.permissions.canManageCircle && circle.ownerId !== m.id)
                              .map(circle => <option key={circle.id} value={`owner:${circle.id}`}>کوردینیتور · {circle.title}</option>)}
                            {manageableRoles.map(role => <option key={`mentor-${role.id}`} value={`mentor:${role.id}`}>منتور · {role.circleTitle} / {role.title}</option>)}
                            {manageableRoles.map(role => <option key={`team-${role.id}`} value={`team:${role.id}`}>عضو تیم · {role.circleTitle} / {role.title}</option>)}
                          </select>
                        )}
                        {m.roleTags && m.roleTags.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5">
                            {m.roleTags.map((tag) => (
                              <span
                                key={tag.id}
                                className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium"
                                style={{
                                  borderColor: `${tag.color}44`,
                                  backgroundColor: `${tag.color}16`,
                                  color: "var(--ink-primary)",
                                }}
                              >
                                {tag.label}
                              </span>
                            ))}
                          </div>
                        ) : m.bitRoles.length === 0 ? (
                          <span className="text-[11px] text-[var(--ink-subtle)]">
                            عضو انجمن
                          </span>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {m.bitRoles.map((br) => (
                              <span
                                key={`${m.id}-${br.bitId}`}
                                className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium"
                                style={{
                                  borderColor: `${br.bitColor}44`,
                                  backgroundColor: `${br.bitColor}16`,
                                  color: "var(--ink-primary)",
                                }}
                              >
                                <span dir="ltr">{br.bitName}</span>
                                <span className="text-[var(--ink-muted)]">·</span>
                                <span
                                  dir={br.role === "member" ? "rtl" : "ltr"}
                                  className="text-[var(--ink-muted)]"
                                >
                                  {BIT_ROLE_LABELS[br.role]}
                                </span>
                              </span>
                            ))}
                          </div>
                        )}
                      </td>

                      {/* Joined Date */}
                      <td className="py-3 px-4 text-[11px] text-[var(--ink-muted)] tabular-nums whitespace-nowrap">
                        {formatJoinedDateTime(m.joinedAt)}
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-2">
                          {!isSelf && (
                            <button
                              type="button"
                              onClick={() => openChatWith(m.id)}
                              title={`ارسال پیام به ${m.fullName}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-muted)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors cursor-pointer"
                            >
                              <MessageSquare className="h-3.5 w-3.5" strokeWidth={1.75} />
                            </button>
                          )}

                          {isSecretary && (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => {
                                  setEditingId(m.id);
                                  setEditName(m.fullName);
                                }}
                                className="h-8 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-[11px] font-medium text-[var(--ink-primary)] hover:border-[var(--accent)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer disabled:opacity-50"
                              >
                                ویرایش نام
                              </button>
                              <button
                                type="button"
                                disabled={isBusy || isSelf}
                                onClick={() => removeMember(m)}
                                title={
                                  isSelf
                                    ? "حذف حساب خودتان مجاز نیست"
                                    : "حذف از انجمن"
                                }
                                className="h-8 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 text-[11px] font-medium text-rose-500 hover:bg-rose-500/20 transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                              >
                                حذف
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
