"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpLeft } from "lucide-react";
import { toPersianDigits } from "@/lib/jalali";

export interface BitNetworkNode {
  id: string;
  name: string;
  slug: string;
  color: string;
  open: number;
  overdue: number;
  blocked: number;
  unassigned: number;
  upcoming7Days: number;
  progress: number;
  href?: string;
}

export interface BitNetworkEdge {
  fromBitId: string;
  toBitId: string;
  fromBitName: string;
  toBitName: string;
  depCount: number;
  blockedCount: number;
  sharedProjectCount: number;
  sampleTitles: string[];
}

export function CrossBitNetwork({
  nodes,
  edges,
}: {
  nodes: BitNetworkNode[];
  edges: BitNetworkEdge[];
}) {
  const [selectedBitId, setSelectedBitId] = useState<string | null>(null);
  const [hoveredEdgeKey, setHoveredEdgeKey] = useState<string | null>(null);

  const layout = useMemo(() => {
    const count = Math.max(nodes.length, 1);
    const cx = 250;
    const cy = 150;
    const rx = nodes.length <= 2 ? 120 : 165;
    const ry = nodes.length <= 2 ? 32 : 96;

    const coords = new Map<string, { x: number; y: number }>();
    nodes.forEach((n, idx) => {
      const angle = (idx / count) * Math.PI * 2 - Math.PI / 2;
      coords.set(n.id, {
        x: cx + Math.cos(angle) * rx,
        y: cy + Math.sin(angle) * ry,
      });
    });
    return coords;
  }, [nodes]);

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedBitId) ?? null,
    [nodes, selectedBitId]
  );

  const relatedEdges = useMemo(() => {
    if (!selectedBitId) return edges;
    return edges.filter(
      (e) => e.fromBitId === selectedBitId || e.toBitId === selectedBitId
    );
  }, [edges, selectedBitId]);

  if (nodes.length === 0) {
    return (
      <div className="py-10 text-center text-xs text-[var(--ink-muted)]">
        هنوز بیتی در این انجمن ثبت نشده است.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-[var(--ink-primary)]">
          وضعیت و تبادل بار بین بیت‌ها
        </h2>

        <div className="flex items-center gap-4 text-[11px] text-[var(--ink-muted)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-[1.5px] w-4 bg-[var(--accent)] inline-block rounded-full" />
            وابستگی تسک
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-[1.5px] w-4 border-t border-dashed border-[var(--ink-subtle)] inline-block" />
            پروژه مشترک
          </span>
          {selectedBitId && (
            <button
              type="button"
              onClick={() => setSelectedBitId(null)}
              className="text-[11px] font-medium text-[var(--accent)] hover:underline cursor-pointer"
            >
              نمایش همه
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        {/* Minimal Borderless SVG Canvas */}
        <div className="lg:col-span-7 flex items-center justify-center py-2">
          <svg
            viewBox="0 0 500 300"
            className="w-full max-w-[520px] h-auto select-none overflow-visible"
            role="img"
            aria-label="شبکه ارتباط بین بیت‌ها"
          >
            <defs>
              <marker
                id="min-arrow"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="5"
                markerHeight="5"
                orient="auto-start-reverse"
              >
                <path d="M 1 2 L 9 5 L 1 8 z" fill="var(--accent)" />
              </marker>
              <marker
                id="min-arrow-risk"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="5"
                markerHeight="5"
                orient="auto-start-reverse"
              >
                <path d="M 1 2 L 9 5 L 1 8 z" fill="#E11D48" />
              </marker>
            </defs>

            {/* Curved Edges */}
            {edges.map((e) => {
              const key = `${e.fromBitId}-${e.toBitId}`;
              const from = layout.get(e.fromBitId);
              const to = layout.get(e.toBitId);
              if (!from || !to) return null;

              const isRelated =
                !selectedBitId ||
                e.fromBitId === selectedBitId ||
                e.toBitId === selectedBitId;
              const isHovered = hoveredEdgeKey === key;

              const dx = to.x - from.x;
              const dy = to.y - from.y;
              const dist = Math.hypot(dx, dy) || 1;
              const pad = 38;
              const x1 = from.x + (dx / dist) * pad;
              const y1 = from.y + (dy / dist) * pad;
              const x2 = to.x - (dx / dist) * pad;
              const y2 = to.y - (dy / dist) * pad;

              const nx = -dy / dist;
              const ny = dx / dist;
              const curve = 24;
              const mx = (x1 + x2) / 2 + nx * curve;
              const my = (y1 + y2) / 2 + ny * curve;

              const hasDeps = e.depCount > 0;
              const hasBlocked = e.blockedCount > 0;
              const strokeColor = hasBlocked
                ? "#E11D48"
                : hasDeps
                  ? "var(--accent)"
                  : "var(--border-strong)";

              const count = hasDeps ? e.depCount : e.sharedProjectCount;

              return (
                <g
                  key={key}
                  opacity={isRelated ? (isHovered ? 1 : 0.78) : 0.14}
                  onMouseEnter={() => setHoveredEdgeKey(key)}
                  onMouseLeave={() => setHoveredEdgeKey(null)}
                  className="transition-opacity duration-150"
                >
                  <path
                    d={`M ${x1} ${y1} Q ${mx} ${my} ${x2} ${y2}`}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth={isHovered ? 2.2 : hasDeps ? 1.6 : 1.15}
                    strokeDasharray={hasDeps ? undefined : "4 4"}
                    markerEnd={
                      hasBlocked
                        ? "url(#min-arrow-risk)"
                        : hasDeps
                          ? "url(#min-arrow)"
                          : undefined
                    }
                  />

                  {/* Small Clean Numeric Node on Edge */}
                  <g transform={`translate(${mx}, ${my})`}>
                    <circle
                      r={isHovered ? 11 : 9}
                      fill="var(--bg-surface)"
                      stroke={strokeColor}
                      strokeWidth={1.25}
                    />
                    <text
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize="9"
                      fontWeight="600"
                      fill={hasBlocked ? "#E11D48" : "var(--ink-primary)"}
                    >
                      {toPersianDigits(count)}
                    </text>
                  </g>
                </g>
              );
            })}

            {/* Minimal Bit Nodes with Progress Arc */}
            {nodes.map((node) => {
              const pos = layout.get(node.id);
              if (!pos) return null;
              const isSelected = selectedBitId === node.id;
              const isDimmed = Boolean(selectedBitId) && !isSelected;
              const hasRisk = node.overdue > 0 || node.blocked > 0;
              const r = 28;
              const circumference = 2 * Math.PI * r;
              const dashOffset =
                circumference - (Math.min(100, Math.max(0, node.progress)) / 100) * circumference;

              return (
                <g
                  key={node.id}
                  transform={`translate(${pos.x}, ${pos.y})`}
                  opacity={isDimmed ? 0.55 : 1}
                  onClick={() =>
                    setSelectedBitId((prev) => (prev === node.id ? null : node.id))
                  }
                  className="cursor-pointer transition-opacity duration-150"
                >
                  {/* Soft ambient halo when selected */}
                  {isSelected && (
                    <circle
                      r={r + 7}
                      fill={node.color}
                      fillOpacity={0.12}
                    />
                  )}

                  {/* Base circle */}
                  <circle
                    r={r}
                    fill="var(--bg-surface)"
                    stroke="var(--border-hairline)"
                    strokeWidth={1.25}
                  />

                  {/* Progress ring */}
                  <circle
                    r={r}
                    fill="none"
                    stroke={node.color}
                    strokeWidth={isSelected ? 3 : 2.25}
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={dashOffset}
                    transform="rotate(-90)"
                  />

                  {/* Clean bit title + count */}
                  <text
                    y={-4}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize="10.5"
                    fontWeight="700"
                    fill="var(--ink-primary)"
                  >
                    {node.name.length > 11 ? `${node.name.slice(0, 10)}…` : node.name}
                  </text>
                  <text
                    y={10}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize="9"
                    fill="var(--ink-muted)"
                  >
                    {toPersianDigits(node.open)} باز
                  </text>

                  {/* Subtle status dot instead of loud exclamation */}
                  {(hasRisk || node.unassigned > 0) && (
                    <circle
                      cx={r * 0.72}
                      cy={-r * 0.72}
                      r={4}
                      fill={hasRisk ? "#E11D48" : "#D97706"}
                      stroke="var(--bg-surface)"
                      strokeWidth={1.5}
                    />
                  )}
                </g>
              );
            })}
          </svg>
        </div>

        {/* Clean Borderless Summary List */}
        <div className="lg:col-span-5 divide-y divide-[var(--border-hairline)]">
          {(selectedNode ? [selectedNode] : nodes).map((n) => {
            const active = selectedBitId === n.id;
            return (
              <div
                key={n.id}
                onClick={() =>
                  setSelectedBitId((prev) => (prev === n.id ? null : n.id))
                }
                className={`py-3 px-2.5 rounded-lg transition-colors cursor-pointer ${
                  active ? "bg-[var(--bg-recessed)]" : "hover:bg-[var(--bg-hover)]/60"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: n.color }}
                    />
                    <span className="text-xs font-semibold text-[var(--ink-primary)] truncate">
                      {n.name}
                    </span>
                    {n.unassigned > 0 && (
                      <span className="h-1.5 w-1.5 rounded-full bg-amber-500" title="دارای تسک بی‌مسئول" />
                    )}
                  </div>

                  <div className="flex items-center gap-3 text-[11px] tabular-nums text-[var(--ink-muted)]">
                    <span>{toPersianDigits(n.open)} باز</span>
                    <span>{toPersianDigits(n.upcoming7Days)} سررسید هفته</span>
                    {(n.overdue > 0 || n.blocked > 0) && (
                      <span className="text-rose-600 dark:text-rose-400 font-medium">
                        {toPersianDigits(n.overdue + n.blocked)} هشدار
                      </span>
                    )}
                    <Link
                      href={n.href || `/bits/${n.slug}`}
                      onClick={(ev) => ev.stopPropagation()}
                      className="text-[var(--ink-subtle)] hover:text-[var(--accent)]"
                      title={`مشاهده ${n.name}`}
                    >
                      <ArrowUpLeft className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}

          {relatedEdges.length > 0 && (
            <div className="pt-3 px-2.5 space-y-1.5">
              <span className="text-[11px] font-medium text-[var(--ink-muted)] block">
                ارتباطات فعال:
              </span>
              <div className="flex flex-wrap gap-1.5">
                {relatedEdges.slice(0, 5).map((e) => (
                  <span
                    key={`${e.fromBitId}-${e.toBitId}`}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-recessed)] px-2.5 py-1 text-[11px] text-[var(--ink-primary)]"
                  >
                    <span>
                      {e.fromBitName} ← {e.toBitName}
                    </span>
                    <span className="text-[var(--ink-muted)] tabular-nums">
                      ({toPersianDigits(e.depCount > 0 ? e.depCount : e.sharedProjectCount)})
                    </span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
