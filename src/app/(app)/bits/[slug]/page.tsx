"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowRight, Trash2, UserPlus } from "lucide-react";
import { useApp } from "@/components/providers/app-context";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { TaskTable } from "@/components/tasks/task-table";
import { TaskDetailDrawer } from "@/components/tasks/task-detail-drawer";
import { WorkloadChart } from "@/components/dashboard/workload-chart";
import { DrilldownDrawer } from "@/components/dashboard/drilldown-drawer";
import type { DrilldownFilter } from "@/components/dashboard/kpi-pulse-strip";
import { ROLE_LABELS } from "@/lib/constants";
import type { HydratedTask } from "@/lib/task-queries";
import type { MemberWorkloadRow } from "@/lib/workload-analytics";

interface BitDetailInfo {
  id: string;
  name: string;
  slug: string;
  description: string;
  color: string;
  members: Array<{
    id: string;
    userId: string;
    fullName: string;
    avatarColor: string;
    role: "coordinator" | "member" | "mentor";
  }>;
}

export default function BitDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const { me, selectedTermId } = useApp();
  const { showToast } = useToast();

  const [bitInfo, setBitInfo] = useState<BitDetailInfo | null>(null);
  const [tasks, setTasks] = useState<HydratedTask[]>([]);
  const [workload, setWorkload] = useState<{
    scope: "association" | "bits";
    rows: MemberWorkloadRow[];
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [focusedTaskId, setFocusedTaskId] = useState<string | null>(null);
  const [drilldown, setDrilldown] = useState<DrilldownFilter | null>(null);

  const [addUserId, setAddUserId] = useState("");
  const [addRole, setAddRole] = useState<"member" | "mentor" | "coordinator">("member");

  const loadAll = useCallback(async () => {
    if (!selectedTermId) return;
    try {
      const bitsRes = await fetch(
        `/api/bits?termId=${encodeURIComponent(selectedTermId)}`,
        { cache: "no-store" }
      );
      if (!bitsRes.ok) return;
      const bd = (await bitsRes.json()) as { bits?: BitDetailInfo[] };
      const found = (bd.bits ?? []).find((b) => b.slug === slug);
      setBitInfo(found ?? null);

      if (found) {
        const tRes = await fetch(
          `/api/tasks?termId=${encodeURIComponent(selectedTermId)}&bitId=${found.id}`,
          { cache: "no-store" }
        );
        if (tRes.ok) {
          const td = await tRes.json();
          setTasks(td.tasks ?? []);
        }

        const canSeeBitWorkload =
          me?.permissions.isSecretary ||
          me?.permissions.coordinatedBitIds.includes(found.id);
        if (canSeeBitWorkload) {
          const wRes = await fetch(
            `/api/analytics/workload?termId=${encodeURIComponent(selectedTermId)}&bitId=${found.id}`,
            { cache: "no-store" }
          );
          if (wRes.ok) setWorkload(await wRes.json());
        } else {
          setWorkload(null);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [slug, selectedTermId, me]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const canManageMembers = Boolean(
    bitInfo &&
      me &&
      (me.permissions.isSecretary ||
        me.permissions.coordinatedBitIds.includes(bitInfo.id))
  );

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bitInfo || !addUserId) return;
    const res = await fetch(`/api/bits/${bitInfo.id}/members`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: addUserId, role: addRole }),
    });
    const d = await res.json();
    if (!res.ok) {
      showToast(d.error || "افزودن عضو ناموفق بود.", "error");
      return;
    }
    showToast("نقش عضو در بیت ثبت شد.", "success");
    setAddUserId("");
    loadAll();
  };

  const handleRemoveMember = async (userId: string) => {
    if (!bitInfo) return;
    const res = await fetch(`/api/bits/${bitInfo.id}/members`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId }),
    });
    if (res.ok) {
      showToast("عضو از این بیت حذف شد.", "info");
      loadAll();
    }
  };

  if (loading) return <Skeleton className="h-96 rounded-2xl" />;
  if (!bitInfo) {
    return (
      <div className="py-16 text-center text-sm text-[var(--ink-muted)]">
        بیت مورد نظر یافت نشد.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/bits"
            className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2 hover:bg-[var(--bg-recessed)]"
          >
            <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <span
                className="h-3 w-3 rounded-full"
                style={{ backgroundColor: bitInfo.color }}
              />
              <h1 className="text-xl font-bold text-[var(--ink-primary)]">
                {bitInfo.name}
              </h1>
            </div>
            <p className="text-xs text-[var(--ink-muted)] mt-0.5">
              {bitInfo.description}
            </p>
          </div>
        </div>
      </div>

      {/* Bit Team Roster */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-bold text-[var(--ink-primary)]">
            اعضا و نقش‌ها در {bitInfo.name}
          </h2>
          {canManageMembers && (
            <form onSubmit={handleAddMember} className="flex flex-wrap items-center gap-2">
              <select
                value={addUserId}
                onChange={(e) => setAddUserId(e.target.value)}
                className="h-8 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs"
              >
                <option value="">انتخاب عضو انجمن...</option>
                {me?.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.fullName}
                  </option>
                ))}
              </select>
              <select
                value={addRole}
                onChange={(e) =>
                  setAddRole(e.target.value as "member" | "mentor" | "coordinator")
                }
                className="h-8 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs"
              >
                <option value="member">عضو بیت</option>
                <option value="mentor">منتور</option>
                {me?.permissions.isSecretary && (
                  <option value="coordinator">کوردینیتور</option>
                )}
              </select>
              <Button type="submit" size="sm">
                <UserPlus className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>افزودن / تغییر نقش</span>
              </Button>
            </form>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          {bitInfo.members.map((m) => (
            <div
              key={m.id}
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
            >
              <span
                className="flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold text-white"
                style={{ backgroundColor: m.avatarColor }}
              >
                {m.fullName.slice(0, 1)}
              </span>
              <span className="font-semibold">{m.fullName}</span>
              <Badge className="bg-[var(--bg-recessed)] border-[var(--border-hairline)] text-[var(--ink-muted)]">
                {ROLE_LABELS[m.role as keyof typeof ROLE_LABELS]}
              </Badge>
              {canManageMembers && (
                <button
                  type="button"
                  onClick={() => handleRemoveMember(m.userId)}
                  className="text-[var(--ink-subtle)] hover:text-rose-600 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Coordinator / Secretary Only Workload for this Bit */}
      {workload && (
        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
          <h2 className="text-sm font-bold text-[var(--ink-primary)] mb-3">
            بار کاری اعضای {bitInfo.name}
          </h2>
          <WorkloadChart
            rows={workload.rows}
            scope={workload.scope}
            onDrilldown={(f) => setDrilldown(f)}
          />
        </section>
      )}

      {/* Bit Tasks */}
      <section className="space-y-3">
        <h2 className="text-sm font-bold text-[var(--ink-primary)]">
          تسک‌های {bitInfo.name}
        </h2>
        <TaskTable
          tasks={tasks}
          onSelectTask={(id) => setFocusedTaskId(id)}
          onToggleComplete={async (t) => {
            await fetch(`/api/tasks/${t.id}/status`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                status: t.status === "completed" ? "in_progress" : "completed",
              }),
            });
            loadAll();
          }}
          onInlineAssign={async (taskId, assigneeId) => {
            await fetch(`/api/tasks/${taskId}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ assigneeId }),
            });
            loadAll();
          }}
        />
      </section>

      <TaskDetailDrawer
        taskId={focusedTaskId}
        allTasks={tasks}
        onClose={() => setFocusedTaskId(null)}
        onChanged={loadAll}
        onSelectTask={(id) => setFocusedTaskId(id)}
      />

      <DrilldownDrawer
        filter={drilldown}
        onClose={() => setDrilldown(null)}
        onOpenTask={(id) => setFocusedTaskId(id)}
      />
    </div>
  );
}
