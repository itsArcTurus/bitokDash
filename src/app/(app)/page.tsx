"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Plus, Wand2 } from "lucide-react";
import { useApp } from "@/components/providers/app-context";
import { Button } from "@/components/ui/button";
import { DashboardSkeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import {
  KpiPulseStrip,
  type DrilldownFilter,
} from "@/components/dashboard/kpi-pulse-strip";
import { ActionRadar } from "@/components/dashboard/action-radar";
import { BitHealthCard } from "@/components/dashboard/bit-health-card";
import { VelocityChart } from "@/components/dashboard/velocity-chart";
import { BackstageTabs } from "@/components/dashboard/backstage-tabs";
import { DrilldownDrawer } from "@/components/dashboard/drilldown-drawer";
import { TaskDetailDrawer } from "@/components/tasks/task-detail-drawer";
import { AiDecomposeModal } from "@/components/tasks/ai-decompose-modal";

import type { BitHealthItem } from "@/components/dashboard/bit-health-card";
import type { VelocityPoint } from "@/components/dashboard/velocity-chart";
import type { HydratedTask } from "@/lib/task-queries";

interface OverviewResponse {
  kpis: {
    total: number;
    open: number;
    completed: number;
    overdue: number;
    attentionNeeded: number;
    pauseRequested: number;
    blocked: number;
    completionRate: number;
  };
  bitHealth: BitHealthItem[];
  velocity: VelocityPoint[];
  actionRadar: HydratedTask[];
}

export default function DashboardPage() {
  const { me, selectedTermId } = useApp();
  const { showToast } = useToast();
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [drilldown, setDrilldown] = useState<DrilldownFilter | null>(null);
  const [focusedTaskId, setFocusedTaskId] = useState<string | null>(null);
  const [aiOpen, setAiOpen] = useState(false);

  const loadOverview = useCallback(async () => {
    if (!selectedTermId) return;
    try {
      const res = await fetch(
        `/api/analytics/overview?termId=${encodeURIComponent(selectedTermId)}`,
        { cache: "no-store" }
      );
      if (res.ok) setOverview(await res.json());
    } finally {
      setLoading(false);
    }
  }, [selectedTermId]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const handleQuickResume = async (taskId: string) => {
    const res = await fetch(`/api/tasks/${taskId}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "in_progress" }),
    });
    if (res.ok) {
      showToast("تسک به وضعیت در حال انجام برگشت.", "success");
      loadOverview();
    }
  };

  const canCreateAny =
    Boolean(me?.permissions.isSecretary) ||
    (me?.permissions.coordinatedBitIds.length ?? 0) > 0;

  if (loading || !overview) {
    return <DashboardSkeleton />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[var(--ink-primary)]">
            نمای کلی {me?.association.name}
          </h1>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            دغدغه‌های اصلی در پیش‌صحنه؛ روی هر شاخص یا نمودار کلیک کنید تا جزئیات دریل‌داون باز شود.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {canCreateAny && (
            <Button variant="outline" onClick={() => setAiOpen(true)}>
              <Wand2 className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.75} />
              <span>تولید تسک از هدف (AI)</span>
            </Button>
          )}
          <Link href="/tasks">
            <Button>
              <Plus className="h-4 w-4" strokeWidth={1.75} />
              <span>فضای کار تسک‌ها</span>
              <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
            </Button>
          </Link>
        </div>
      </div>

      {/* Frontstage Row 1: Unified KPI Pulse */}
      <KpiPulseStrip
        kpis={overview.kpis}
        onDrilldown={(filter) => setDrilldown(filter)}
      />

      {/* Frontstage Row 2: Action Radar */}
      <ActionRadar
        tasks={overview.actionRadar ?? []}
        onOpenTask={(id) => setFocusedTaskId(id)}
        onQuickResumeUnblocked={handleQuickResume}
      />

      {/* Frontstage Row 3: Bit Health + Velocity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5">
          <BitHealthCard
            bits={overview.bitHealth ?? []}
            onDrilldown={(filter) => setDrilldown(filter)}
          />
        </div>
        <div className="lg:col-span-7">
          <VelocityChart data={overview.velocity ?? []} />
        </div>
      </div>

      {/* Backstage: Deep Drill-Down Analytics Tabs */}
      <BackstageTabs
        onDrilldown={(filter) => setDrilldown(filter)}
        onOpenTask={(id) => setFocusedTaskId(id)}
      />

      <DrilldownDrawer
        filter={drilldown}
        onClose={() => setDrilldown(null)}
        onOpenTask={(id) => setFocusedTaskId(id)}
      />

      <TaskDetailDrawer
        taskId={focusedTaskId}
        allTasks={overview.actionRadar ?? []}
        onClose={() => setFocusedTaskId(null)}
        onChanged={loadOverview}
        onSelectTask={(id) => setFocusedTaskId(id)}
      />

      <AiDecomposeModal
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        onCreated={loadOverview}
      />
    </div>
  );
}
