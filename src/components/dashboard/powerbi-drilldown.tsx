"use client";

import React, { useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  ChevronLeft,
  Layers,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TASK_STATUS_META } from "@/lib/constants";
import { toPersianDigits } from "@/lib/jalali";
import type {
  DrillLeafTask,
  DrillNode,
  PowerBiTree,
} from "@/lib/powerbi-types";

export function PowerBiDrilldown({
  tree,
  onSelectTask,
}: {
  tree: PowerBiTree;
  onSelectTask: (taskId: string, href?: string) => void;
}) {
  const [level1Key, setLevel1Key] = useState<string | null>(null);
  const [level2Key, setLevel2Key] = useState<string | null>(null);

  const depth = level2Key ? 2 : level1Key ? 1 : 0;

  const level1Data = level1Key ? tree.level1ByKey[level1Key] : null;
  const level2Data =
    level1Key && level2Key
      ? tree.level2ByCompositeKey[`${level1Key}::${level2Key}`]
      : null;

  const selectedLevel0 = level1Key
    ? tree.level0.find((n) => n.key === level1Key)
    : null;
  const selectedLevel1 =
    level1Data && level2Key
      ? level1Data.nodes.find((n) => n.key === level2Key)
      : null;

  const currentNodes: DrillNode[] =
    depth === 0 ? tree.level0 : depth === 1 && level1Data ? level1Data.nodes : [];

  const stepBack = () => {
    if (level2Key) setLevel2Key(null);
    else if (level1Key) setLevel1Key(null);
  };

  const handleNodeClick = (node: DrillNode) => {
    if (depth === 0 && tree.level1ByKey[node.key]) {
      setLevel1Key(node.key);
    } else if (
      depth === 1 &&
      level1Key &&
      tree.level2ByCompositeKey[`${level1Key}::${node.key}`]
    ) {
      setLevel2Key(node.key);
    }
  };

  const activeTargetHref =
    depth === 2 && level2Data
      ? level2Data.targetHref
      : depth === 1 && level1Data
        ? level1Data.targetHref
        : "/events";

  return (
    <div className="space-y-4">
      {/* Power BI Breadcrumb + Step Back Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => {
              setLevel1Key(null);
              setLevel2Key(null);
            }}
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 transition-colors cursor-pointer ${
              depth === 0
                ? "font-bold text-[var(--ink-primary)] bg-[var(--bg-recessed)]"
                : "text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.75} />
            <span>{tree.rootTitle}</span>
          </button>

          {selectedLevel0 && (
            <>
              <ChevronLeft className="h-3.5 w-3.5 text-[var(--ink-subtle)]" strokeWidth={1.75} />
              <button
                type="button"
                onClick={() => setLevel2Key(null)}
                className={`rounded-lg px-2 py-1 transition-colors cursor-pointer ${
                  depth === 1
                    ? "font-bold text-[var(--ink-primary)] bg-[var(--bg-recessed)]"
                    : "text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                }`}
              >
                {selectedLevel0.label}
              </button>
            </>
          )}

          {selectedLevel1 && (
            <>
              <ChevronLeft className="h-3.5 w-3.5 text-[var(--ink-subtle)]" strokeWidth={1.75} />
              <span className="rounded-lg bg-[var(--bg-recessed)] px-2 py-1 font-bold text-[var(--ink-primary)]">
                {selectedLevel1.label}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          {depth > 0 && (
            <Button size="sm" variant="ghost" onClick={stepBack}>
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>بازگشت</span>
            </Button>
          )}
          <Link href={activeTargetHref}>
            <Button size="sm" variant="outline">
              <span>ورود به بخش مربوطه</span>
              <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
            </Button>
          </Link>
        </div>
      </div>

      {/* In-Place Animated Drill-Down Canvas */}
      <AnimatePresence mode="wait">
        {depth < 2 ? (
          <motion.div
            key={`level-${depth}-${level1Key ?? "root"}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16 }}
            className="space-y-3"
          >
            {currentNodes.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--border-hairline)] py-12 text-center text-xs text-[var(--ink-muted)]">
                داده‌ای برای نمایش در این سطح وجود ندارد.
              </div>
            ) : (
              <>
                <div className="h-56 w-full" dir="ltr">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={currentNodes}
                      margin={{ top: 8, right: 12, left: -12, bottom: 4 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="var(--border-hairline)"
                      />
                      <XAxis
                        dataKey="label"
                        interval={0}
                        tick={{ fontSize: 11, fill: "var(--ink-muted)" }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        allowDecimals={false}
                        tickFormatter={(v) => toPersianDigits(v)}
                        tick={{ fontSize: 11, fill: "var(--ink-muted)" }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        cursor={{ fill: "var(--chart-hover)" }}
                        contentStyle={{
                          backgroundColor: "var(--bg-surface)",
                          borderColor: "var(--border-hairline)",
                          borderRadius: "12px",
                          fontSize: "12px",
                          direction: "rtl",
                          color: "var(--ink-primary)",
                        }}
                        itemStyle={{ color: "var(--ink-primary)" }}
                        labelStyle={{ color: "var(--ink-muted)" }}
                        formatter={(v) => [
                          toPersianDigits(Number(v)),
                          "تعداد تسک (برای جزئیات کلیک کنید)",
                        ]}
                      />
                      <Bar
                        dataKey="count"
                        radius={[6, 6, 0, 0]}
                        cursor="pointer"
                        onClick={(entry) => {
                          if (entry?.key) handleNodeClick(entry as DrillNode);
                        }}
                      >
                        {currentNodes.map((n) => (
                          <Cell key={n.key} fill={n.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                {/* Clickable drill targets directly under the bars */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {currentNodes.map((node) => (
                    <button
                      key={node.key}
                      type="button"
                      onClick={() => handleNodeClick(node)}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-right hover:bg-[var(--bg-hover)] hover:border-[var(--accent)] transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: node.color }}
                        />
                        <span className="text-xs font-medium text-[var(--ink-primary)] truncate">
                          {node.label}
                        </span>
                      </div>
                      <span className="text-xs font-bold tabular-nums text-[var(--ink-muted)] shrink-0">
                        {toPersianDigits(node.count)}
                      </span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </motion.div>
        ) : (
          <motion.div
            key={`level-2-${level1Key}-${level2Key}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16 }}
            className="space-y-3"
          >
            <div className="flex items-center justify-between gap-2 rounded-xl bg-[var(--bg-recessed)] px-3.5 py-2.5">
              <div>
                <div className="text-xs font-bold text-[var(--ink-primary)]">
                  {level2Data?.title}
                </div>
                <div className="text-[11px] text-[var(--ink-muted)]">
                  {level2Data?.subtitle}
                </div>
              </div>
              <Link
                href={activeTargetHref}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent)] hover:underline"
              >
                <span>مشاهده کامل در بخش</span>
                <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
              </Link>
            </div>

            <div className="divide-y divide-[var(--border-hairline)] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] max-h-72 overflow-y-auto">
              {(level2Data?.tasks ?? []).map((t: DrillLeafTask) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onSelectTask(t.id, t.href)}
                  className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-right hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2 w-2 rounded-full shrink-0"
                        style={{ backgroundColor: t.bitColor }}
                      />
                      <span className="text-xs font-semibold text-[var(--ink-primary)] truncate">
                        {t.title}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center gap-2.5 text-[11px] text-[var(--ink-muted)]">
                      <span className="inline-flex items-center gap-1">
                        <Layers className="h-3 w-3" strokeWidth={1.75} />
                        {t.bitName}
                      </span>
                      <span>{t.assigneeName ?? "بدون مسئول"}</span>
                      {t.reason && (
                        <span className="truncate max-w-[200px] text-amber-500">
                          {t.reason}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Badge className={TASK_STATUS_META[t.status].pillClass}>
                      {TASK_STATUS_META[t.status].shortLabel}
                    </Badge>
                    <span
                      className={`text-[11px] tabular-nums ${
                        t.isOverdue
                          ? "font-bold text-rose-500"
                          : "text-[var(--ink-muted)]"
                      }`}
                    >
                      {t.deadlineLabel}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
