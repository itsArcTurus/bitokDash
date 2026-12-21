"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowUpLeft,
  Award,
  CheckCircle2,
  FolderKanban,
  PauseCircle,
  Plus,
  Search,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { useApp } from "@/components/providers/app-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Modal } from "@/components/ui/modal";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { toPersianDigits } from "@/lib/jalali";

interface RoleMemberItem {
  userId: string;
  fullName: string;
  activeCount: number;
  completedCount: number;
  overdueCount: number;
  pausedCount: number;
}

interface RoleItem {
  id: string;
  circleId: string;
  circleTitle: string;
  circleKind: "association" | "bit" | "event" | "workgroup";
  circleStatus: "active" | "completed" | "archived";
  parentBitTitle: string | null;
  title: string;
  description: string;
  mentorId: string | null;
  mentorName: string | null;
  members: RoleMemberItem[];
  stats: {
    total: number;
    inProgress: number;
    completed: number;
    unassigned: number;
    paused: number;
    overdue: number;
    pendingRequests: number;
  };
  canManageCircle: boolean;
  canManageRole: boolean;
  isMyMentoredRole: boolean;
  isMyMemberRole: boolean;
}

interface WorkloadRow {
  userId: string;
  fullName: string;
  roleTitles: string[];
  activeCount: number;
  overdueCount: number;
  pausedCount: number;
  completedCount: number;
}

interface ManageableCircleOption {
  id: string;
  title: string;
  kind: string;
  canChooseMentor: boolean;
  members: Array<{ userId: string; fullName: string }>;
}

export default function RolesAndMentorsPage() {
  const { me } = useApp();
  const { showToast } = useToast();

  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [teamWorkload, setTeamWorkload] = useState<WorkloadRow[]>([]);
  const [manageableCircles, setManageableCircles] = useState<ManageableCircleOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [search, setSearch] = useState("");
  const [circleFilter, setCircleFilter] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [newCircleId, setNewCircleId] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newMentorId, setNewMentorId] = useState("");

  const [addMemberByRole, setAddMemberByRole] = useState<Record<string, string>>({});

  const loadAll = useCallback(async () => {
    try {
      const res = await fetch("/api/roles", { cache: "no-store" });
      if (res.ok) {
        const d = await res.json();
        setRoles(d.roles ?? []);
        setTeamWorkload(d.teamWorkload ?? []);
        setManageableCircles(d.manageableCircles ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
    const onRefresh = () => void loadAll();
    window.addEventListener("bitok:data-changed", onRefresh);
    return () => window.removeEventListener("bitok:data-changed", onRefresh);
  }, [loadAll]);

  const circleOptions = useMemo(
    () => [...manageableCircles].sort((a, b) => Number(b.kind === "event") - Number(a.kind === "event")),
    [manageableCircles]
  );

  useEffect(() => {
    if (createOpen && !newCircleId && circleOptions.length > 0) {
      setNewCircleId(circleOptions[0].id);
    }
  }, [createOpen, newCircleId, circleOptions]);

  const circleOptionsMap = useMemo(
    () => new Map(manageableCircles.map((c) => [c.id, c])),
    [manageableCircles]
  );

  const myRoles = useMemo(
    () => roles.filter((r) => r.isMyMentoredRole || r.isMyMemberRole),
    [roles]
  );

  const filteredRoles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return roles.filter((r) => {
      if (circleFilter && r.circleId !== circleFilter) return false;
      if (
        q &&
        !r.title.toLowerCase().includes(q) &&
        !r.circleTitle.toLowerCase().includes(q) &&
        !(r.mentorName ?? "").toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [roles, circleFilter, search]);

  const rolesGroupedByCircle = useMemo(() => {
    const map = new Map<
      string,
      { circleId: string; circleTitle: string; parentBitTitle: string | null; circleStatus: string; items: RoleItem[] }
    >();
    for (const r of filteredRoles) {
      const entry = map.get(r.circleId) ?? {
        circleId: r.circleId,
        circleTitle: r.circleTitle,
        parentBitTitle: r.parentBitTitle,
        circleStatus: r.circleStatus,
        items: [],
      };
      entry.items.push(r);
      map.set(r.circleId, entry);
    }
    return Array.from(map.values());
  }, [filteredRoles]);

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCircleId || !newTitle.trim()) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/circles/${encodeURIComponent(newCircleId)}/roles`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: newTitle.trim(),
          description: newDesc.trim(),
          mentorId: circleOptionsMap.get(newCircleId)?.canChooseMentor ? newMentorId || undefined : me?.user.id,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(d.error || "ساخت نقش کاری ناموفق بود.", "error");
        return;
      }
      showToast("نقش کاری جدید ساخته شد.", "success");
      setNewTitle("");
      setNewDesc("");
      setNewMentorId("");
      setCreateOpen(false);
      await loadAll();
    } finally {
      setBusy(false);
    }
  };

  const createTeamTask = async (event: React.FormEvent<HTMLFormElement>, role: RoleItem) => {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const title = String(fields.get("title") ?? "").trim();
    if (!title) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/circles/${encodeURIComponent(role.circleId)}/tasks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, roleId: role.id, assigneeId: fields.get("assignee") || null }),
      });
      if (!res.ok) throw new Error((await res.json()).error || "ثبت تسک ممکن نشد.");
      form.reset();
      window.dispatchEvent(new Event("bitok:data-changed"));
      showToast("تسک در تیم و رویداد ثبت شد.", "success");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "ثبت تسک ممکن نشد.", "error");
    } finally {
      setBusy(false);
    }
  };

  const handleChangeMentor = async (roleId: string, mentorId: string | null) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/roles/${encodeURIComponent(roleId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mentorId }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(d.error || "تغییر منتور ممکن نشد.", "error");
        return;
      }
      showToast("منتور نقش به‌روزرسانی شد.", "success");
      await loadAll();
    } finally {
      setBusy(false);
    }
  };

  const handleAddMember = async (roleId: string) => {
    const userId = addMemberByRole[roleId];
    if (!userId) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/roles/${encodeURIComponent(roleId)}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(d.error || "افزودن عضو به نقش ناموفق بود.", "error");
        return;
      }
      setAddMemberByRole((prev) => ({ ...prev, [roleId]: "" }));
      showToast("عضو به نقش اضافه شد.", "success");
      await loadAll();
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveMember = async (roleId: string, userId: string) => {
    setBusy(true);
    try {
      const res = await fetch(
        `/api/roles/${encodeURIComponent(roleId)}/members/${encodeURIComponent(userId)}`,
        { method: "DELETE" }
      );
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(d.error || "حذف عضو از نقش ممکن نشد.", "error");
        return;
      }
      showToast("عضو از نقش خارج شد.", "info");
      await loadAll();
    } finally {
      setBusy(false);
    }
  };

  const selectedCircleMembers = newCircleId
    ? circleOptionsMap.get(newCircleId)?.members ?? []
    : [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[var(--ink-primary)]">
            نقش‌ها و منتورها
          </h1>
          <p className="text-xs text-[var(--ink-muted)] mt-0.5">
            مدیریت نقش‌های کاری، منتورها، اعضای هر نقش و پایش بار کاری تیم تحت هدایت
          </p>
        </div>

        {circleOptions.length > 0 && (
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            <span>تیم یا نقش کاری جدید</span>
          </Button>
        )}
      </div>

      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-32 rounded-2xl" />
          <Skeleton className="h-48 rounded-2xl" />
        </div>
      ) : (
        <>
          {/* Section 1: My Mentored Roles / My Member Roles */}
          {myRoles.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center gap-2">
                <Award className="h-4 w-4 text-[var(--accent)]" />
                <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                  نقش‌های تحت منتورینگ و عضویت من ({toPersianDigits(myRoles.length)})
                </h2>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                {myRoles.map((r) => {
                  const progress =
                    r.stats.total === 0
                      ? 0
                      : Math.round((r.stats.completed / r.stats.total) * 100);
                  return (
                    <div
                      key={`my-${r.id}`}
                      className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-sm font-bold text-[var(--ink-primary)]">
                              {r.title}
                            </span>
                            {r.isMyMentoredRole && (
                              <Badge className="bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent)]/30">
                                منتور شما هستید
                              </Badge>
                            )}
                          </div>
                          <div className="text-[11px] text-[var(--ink-muted)] mt-0.5">
                            {r.circleTitle}
                            {r.parentBitTitle ? ` · ${r.parentBitTitle}` : ""}
                          </div>
                        </div>
                        <Link
                          href={`#team-${r.id}`} onClick={() => { setCircleFilter(""); setSearch(""); }}
                          className="text-[var(--ink-muted)] hover:text-[var(--accent)]"
                          title="مشاهده و مدیریت تیم"
                        >
                          <ArrowUpLeft className="h-4 w-4" />
                        </Link>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-[11px] tabular-nums">
                        <span className="rounded-md bg-[var(--bg-recessed)] px-2 py-0.5">
                          {toPersianDigits(r.members.length)} عضو
                        </span>
                        <span className="rounded-md bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300 px-2 py-0.5">
                          {toPersianDigits(r.stats.inProgress)} در جریان
                        </span>
                        {r.stats.overdue > 0 && (
                          <span className="rounded-md bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300 px-2 py-0.5">
                            {toPersianDigits(r.stats.overdue)} عقب‌افتاده
                          </span>
                        )}
                        {r.stats.pendingRequests > 0 && (
                          <span className="rounded-md bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300 px-2 py-0.5">
                            {toPersianDigits(r.stats.pendingRequests)} درخواست باز
                          </span>
                        )}
                      </div>

                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px] text-[var(--ink-muted)] tabular-nums">
                          <span>پیشرفت تسک‌های نقش</span>
                          <span>
                            {toPersianDigits(r.stats.completed)} / {toPersianDigits(r.stats.total)} ({toPersianDigits(progress)}٪)
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-[var(--bg-recessed)] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[var(--accent)]"
                            style={{ width: `${progress}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Section 2: Scoped Team Workload for Owners & Mentors */}
          {teamWorkload.length > 0 && (
            <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Activity className="h-4 w-4 text-[var(--accent)]" />
                  <h2 className="text-sm font-bold text-[var(--ink-primary)]">
                    بار کاری تیم تحت هدایت شما ({toPersianDigits(teamWorkload.length)} نفر)
                  </h2>
                </div>
                <span className="text-[11px] text-[var(--ink-muted)]">
                  فقط اعضای محدودهٔ تحت مدیریت یا منتورینگ شما نمایش داده می‌شوند
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead className="border-b border-[var(--border-hairline)] text-[var(--ink-muted)]">
                    <tr>
                      <th className="py-2 px-2 font-semibold">عضو</th>
                      <th className="py-2 px-2 font-semibold">نقش‌های کاری</th>
                      <th className="py-2 px-2 font-semibold">در جریان</th>
                      <th className="py-2 px-2 font-semibold">عقب‌افتاده</th>
                      <th className="py-2 px-2 font-semibold">متوقف</th>
                      <th className="py-2 px-2 font-semibold">تکمیل‌شده</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-hairline)] tabular-nums">
                    {teamWorkload.map((w) => (
                      <tr key={w.userId} className="hover:bg-[var(--bg-hover)]/50">
                        <td className="py-2.5 px-2 font-semibold text-[var(--ink-primary)]">
                          {w.fullName}
                        </td>
                        <td className="py-2.5 px-2 text-[var(--ink-muted)]">
                          {w.roleTitles.length > 0 ? w.roleTitles.join("، ") : "—"}
                        </td>
                        <td className="py-2.5 px-2">
                          <Badge className="bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300">
                            {toPersianDigits(w.activeCount)}
                          </Badge>
                        </td>
                        <td className="py-2.5 px-2">
                          {w.overdueCount > 0 ? (
                            <Badge className="bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300">
                              {toPersianDigits(w.overdueCount)}
                            </Badge>
                          ) : (
                            <span className="text-[var(--ink-subtle)]">۰</span>
                          )}
                        </td>
                        <td className="py-2.5 px-2">
                          {w.pausedCount > 0 ? (
                            <Badge className="bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300">
                              <PauseCircle className="h-3 w-3" />
                              {toPersianDigits(w.pausedCount)}
                            </Badge>
                          ) : (
                            <span className="text-[var(--ink-subtle)]">۰</span>
                          )}
                        </td>
                        <td className="py-2.5 px-2 text-emerald-700 dark:text-emerald-400 font-medium">
                          <span className="inline-flex items-center gap-1">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {toPersianDigits(w.completedCount)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Filter Bar for Roles */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative w-full sm:w-64">
              <Search className="absolute right-3 top-2.5 h-3.5 w-3.5 text-[var(--ink-muted)]" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="جستجوی نقش، منتور یا رویداد..."
                className="h-9 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] pr-8 pl-3 text-xs outline-none focus:border-[var(--accent)]"
              />
            </div>

            {roles.length > 0 && (
              <select
                value={circleFilter}
                onChange={(e) => setCircleFilter(e.target.value)}
                className="h-9 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs outline-none"
              >
                <option value="">همه دایره‌ها</option>
                {Array.from(
                  new Map(roles.map((r) => [r.circleId, r.circleTitle])).entries()
                ).map(([cid, ctitle]) => (
                  <option key={cid} value={cid}>
                    {ctitle}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Section 3: Roles Grouped by Circle */}
          {rolesGroupedByCircle.length === 0 ? (
            <EmptyState
              icon={Users}
              title="نقش کاری در دسترس شما ثبت نشده است"
              description={
                circleOptions.length > 0
                  ? "از دکمهٔ «تیم یا نقش کاری جدید» برای تعریف تیم‌ها و منتورهای رویدادها استفاده کنید."
                  : "در حال حاضر عضو یا منتور نقشی نیستید."
              }
            />
          ) : (
            <div className="space-y-4">
              {rolesGroupedByCircle.map((grp) => {
                const circleInfo = circleOptionsMap.get(grp.circleId);
                return (
                  <section
                    key={grp.circleId}
                    className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-3">
                      <div className="flex items-center gap-2">
                        <FolderKanban className="h-4 w-4 text-[var(--accent)]" />
                        <Link
                          href={`/events/${grp.circleId}`}
                          className="text-sm font-bold text-[var(--ink-primary)] hover:text-[var(--accent)]"
                        >
                          {grp.circleTitle}
                        </Link>
                        {grp.parentBitTitle && (
                          <Badge className="bg-[var(--bg-recessed)] text-[var(--ink-muted)] border-[var(--border-hairline)]">
                            {grp.parentBitTitle}
                          </Badge>
                        )}
                      </div>
                      <Link
                        href={`/events/${grp.circleId}`}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
                      >
                        <span>ورود به صفحه رویداد</span>
                        <ArrowUpLeft className="h-3.5 w-3.5" />
                      </Link>
                    </div>

                    <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                      {grp.items.map((r) => {
                        const availableMembers = (circleInfo?.members ?? []).filter(
                          (m) => !r.members.some((rm) => rm.userId === m.userId)
                        );
                        return (
                          <div
                            id={`team-${r.id}`} key={r.id}
                            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 space-y-3 text-xs"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div>
                                <div className="font-bold text-[var(--ink-primary)] text-sm">
                                  {r.title}
                                </div>
                                {r.description && (
                                  <p className="text-[11px] text-[var(--ink-muted)] mt-0.5">
                                    {r.description}
                                  </p>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 tabular-nums text-[11px]">
                                <Badge className="bg-[var(--bg-surface)] text-[var(--ink-muted)] border-[var(--border-hairline)]">
                                  {toPersianDigits(r.stats.completed)}/{toPersianDigits(r.stats.total)} تسک
                                </Badge>
                              </div>
                            </div>

                            {/* Mentor Selector / Display */}
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2">
                              <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--ink-muted)]">
                                <UserCheck className="h-3.5 w-3.5 text-[var(--accent)]" />
                                <span>منتور نقش:</span>
                              </span>
                              {r.canManageCircle && r.circleStatus === "active" && circleInfo ? (
                                <select
                                  value={r.mentorId ?? ""}
                                  disabled={busy}
                                  onChange={(e) =>
                                    void handleChangeMentor(r.id, e.target.value || null)
                                  }
                                  className="h-7 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-xs outline-none"
                                >
                                  <option value="">بدون منتور</option>
                                  {circleInfo.members.map((m) => (
                                    <option key={m.userId} value={m.userId}>
                                      {m.fullName}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <span className="font-semibold text-[var(--ink-primary)]">
                                  {r.mentorName ?? "تعیین‌نشده"}
                                </span>
                              )}
                            </div>

                            {r.canManageRole && r.circleStatus === "active" && (r.circleKind === "event" || r.circleKind === "workgroup") && (
                              <details className="rounded-lg border border-[var(--border-hairline)] p-2">
                                <summary className="cursor-pointer font-semibold">تسک جدید برای این تیم</summary>
                                <form className="mt-2 flex flex-wrap gap-2" onSubmit={(event) => void createTeamTask(event, r)}>
                                  <input required name="title" maxLength={160} aria-label="عنوان تسک" placeholder="عنوان تسک" className="min-w-0 flex-1 rounded border p-2" />
                                  <select name="assignee" aria-label="مسئول تسک" className="rounded border p-2">
                                    <option value="">بدون مسئول</option>
                                    {r.members.map(m => <option key={m.userId} value={m.userId}>{m.fullName}</option>)}
                                  </select>
                                  <Button type="submit" size="sm" disabled={busy}>ثبت تسک</Button>
                                </form>
                              </details>
                            )}
                            {/* Role Members */}
                            <div className="space-y-2">
                              <div className="text-[11px] font-medium text-[var(--ink-muted)]">
                                اعضای نقش ({toPersianDigits(r.members.length)}):
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {r.members.length === 0 ? (
                                  <span className="text-[11px] text-[var(--ink-subtle)]">
                                    هنوز عضوی در این نقش ثبت نشده است.
                                  </span>
                                ) : (
                                  r.members.map((rm) => (
                                    <span
                                      key={rm.userId}
                                      className="inline-flex items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px]"
                                    >
                                      <span>{rm.fullName}</span>
                                      {r.canManageRole && (
                                        <span className="text-[10px] text-[var(--ink-subtle)] tabular-nums">
                                          ({toPersianDigits(rm.activeCount)} فعال)
                                        </span>
                                      )}
                                      {r.canManageRole && r.circleStatus === "active" && (
                                        <button
                                          type="button"
                                          disabled={busy}
                                          onClick={() => void handleRemoveMember(r.id, rm.userId)}
                                          className="text-[var(--ink-subtle)] hover:text-rose-600 cursor-pointer"
                                          title="حذف از نقش"
                                        >
                                          <X className="h-3 w-3" />
                                        </button>
                                      )}
                                    </span>
                                  ))
                                )}
                              </div>

                              {r.canManageRole &&
                                r.circleStatus === "active" &&
                                availableMembers.length > 0 && (
                                  <div className="flex items-center gap-2 pt-1">
                                    <select
                                      value={addMemberByRole[r.id] ?? ""}
                                      onChange={(e) =>
                                        setAddMemberByRole((prev) => ({
                                          ...prev,
                                          [r.id]: e.target.value,
                                        }))
                                      }
                                      className="h-7 flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 text-xs outline-none"
                                    >
                                      <option value="">افزودن عضو به این نقش...</option>
                                      {availableMembers.map((m) => (
                                        <option key={m.userId} value={m.userId}>
                                          {m.fullName}
                                        </option>
                                      ))}
                                    </select>
                                    <Button
                                      size="sm"
                                      variant="secondary"
                                      disabled={busy || !addMemberByRole[r.id]}
                                      onClick={() => void handleAddMember(r.id)}
                                      className="h-7 text-[11px]"
                                    >
                                      افزودن
                                    </Button>
                                  </div>
                                )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Create Role Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="ساخت تیم یا نقش کاری در رویداد"
      >
        <form onSubmit={handleCreateRole} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--ink-muted)] mb-1">
              رویداد یا دایرهٔ تیم
            </label>
            <select
              required
              value={newCircleId}
              onChange={(e) => {
                setNewCircleId(e.target.value);
                setNewMentorId("");
              }}
              className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs outline-none"
            >
              {circleOptions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--ink-muted)] mb-1">
              عنوان نقش کاری
            </label>
            <input
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="مثلاً: طراحی سوالات، زیرساخت فنی..."
              className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs outline-none focus:border-[var(--accent)]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--ink-muted)] mb-1">
              توضیح (اختیاری)
            </label>
            <textarea
              rows={2}
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5 text-xs outline-none focus:border-[var(--accent)]"
            />
          </div>

          {circleOptionsMap.get(newCircleId)?.canChooseMentor && <div>
            <label className="block text-xs font-medium text-[var(--ink-muted)] mb-1">
              منتور مسئول تیم (از اعضای رویداد)
            </label>
            <select
              value={newMentorId}
              onChange={(e) => setNewMentorId(e.target.value)}
              className="h-9 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs outline-none"
            >
              <option value="">بدون منتور</option>
              {selectedCircleMembers.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.fullName}
                </option>
              ))}
            </select>
          </div>}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              انصراف
            </Button>
            <Button type="submit" loading={busy} disabled={!newTitle.trim() || !newCircleId}>
              ساخت نقش
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
