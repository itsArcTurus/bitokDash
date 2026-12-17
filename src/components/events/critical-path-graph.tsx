"use client";

import React, {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { useReducedMotion } from "motion/react";
import {
  AlertOctagon,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileCode2,
  Focus,
  GitBranch,
  Maximize2,
  Pause,
  Play,
  PlayCircle,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SearchableTaskSelect } from "@/components/ui/searchable-task-select";
import { PRIORITY_META, TASK_STATUS_META } from "@/lib/constants";
import type {
  CriticalPathEdge,
  CriticalPathNode,
  EventCriticalPathResult,
} from "@/lib/critical-path";
import {
  formatJalali,
  formatRelativeJalali,
  toPersianDigits,
} from "@/lib/jalali";

const NODE_W = 220;
const NODE_H = 86;
const STAGE_GAP = 76;
const NODE_V_GAP = 16;
const LANE_PAD_Y = 20;
const LANE_GAP = 12;
const PAD_TOP = 54;
const PAD_BOTTOM = 28;
const LEFT_MARGIN = 36;
const RIGHT_RAIL = 164;
const INNER_PAD = 24;

interface NodePosition {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface LaneLayout {
  id: string;
  label: string;
  color: string;
  y: number;
  height: number;
  taskCount: number;
}

interface StageLayout {
  stage: number;
  x: number;
  centerX: number;
  hasCritical: boolean;
}

interface GraphLayout {
  width: number;
  height: number;
  lanes: LaneLayout[];
  stages: StageLayout[];
  positions: Record<string, NodePosition>;
  edgePaths: Record<string, string>;
}

function computeGraphLayout(analysis: EventCriticalPathResult): GraphLayout {
  const maxStage = analysis.nodes.reduce((m, n) => Math.max(m, n.stage), 0);
  const stageCount = maxStage + 1;
  const width =
    LEFT_MARGIN +
    stageCount * NODE_W +
    maxStage * STAGE_GAP +
    INNER_PAD +
    RIGHT_RAIL;

  const stageRightEdge = (stage: number) =>
    width - RIGHT_RAIL - INNER_PAD - stage * (NODE_W + STAGE_GAP);

  const stages: StageLayout[] = Array.from({ length: stageCount }, (_, s) => {
    const x = stageRightEdge(s) - NODE_W;
    return {
      stage: s,
      x,
      centerX: x + NODE_W / 2,
      hasCritical: analysis.nodes.some((n) => n.stage === s && n.isCritical),
    };
  });

  const lanesInput =
    analysis.lanes.length > 0
      ? analysis.lanes
      : [{ id: "__empty", label: "عمومی", color: analysis.event.color }];

  const lanes: LaneLayout[] = [];
  const positions: Record<string, NodePosition> = {};

  let curY = PAD_TOP;
  for (const lane of lanesInput) {
    const laneNodes = analysis.nodes.filter((n) => n.laneId === lane.id);
    const byStage = new Map<number, CriticalPathNode[]>();
    for (const n of laneNodes) {
      const list = byStage.get(n.stage) ?? [];
      list.push(n);
      byStage.set(n.stage, list);
    }

    let maxStack = 1;
    for (const list of byStage.values()) {
      if (list.length > maxStack) maxStack = list.length;
    }

    const height =
      LANE_PAD_Y * 2 + maxStack * NODE_H + (maxStack - 1) * NODE_V_GAP;

    lanes.push({
      id: lane.id,
      label: lane.label,
      color: lane.color,
      y: curY,
      height,
      taskCount: laneNodes.length,
    });

    for (const [stage, list] of byStage.entries()) {
      const sorted = [...list].sort((a, b) => {
        if (a.isCritical !== b.isCritical) return a.isCritical ? -1 : 1;
        if (a.earliestStart !== b.earliestStart)
          return a.earliestStart - b.earliestStart;
        return a.title.localeCompare(b.title);
      });

      const stackH =
        sorted.length * NODE_H + Math.max(0, sorted.length - 1) * NODE_V_GAP;
      const startY = curY + (height - stackH) / 2;
      const x = stageRightEdge(stage) - NODE_W;

      sorted.forEach((node, idx) => {
        positions[node.id] = {
          x,
          y: startY + idx * (NODE_H + NODE_V_GAP),
          w: NODE_W,
          h: NODE_H,
        };
      });
    }

    curY += height + LANE_GAP;
  }

  const height = Math.max(260, curY - LANE_GAP + PAD_BOTTOM);
  const nodeMap = new Map(analysis.nodes.map((n) => [n.id, n]));
  const edgePaths: Record<string, string> = {};

  for (const edge of analysis.edges) {
    const fromPos = positions[edge.from];
    const toPos = positions[edge.to];
    if (!fromPos || !toPos) continue;

    const fromNode = nodeMap.get(edge.from);
    const toNode = nodeMap.get(edge.to);

    // RTL flow: prerequisite (right) exits from its left edge -> dependent (left) enters at its right edge
    const x1 = fromPos.x;
    const y1 = fromPos.y + fromPos.h / 2;
    const x2 = toPos.x + toPos.w;
    const y2 = toPos.y + toPos.h / 2;

    if (x1 <= x2) {
      // Fallback loop curve if stages are ever inverted
      const arc = Math.max(54, Math.abs(x2 - x1) * 0.45);
      edgePaths[edge.id] = `M ${x1} ${y1} C ${x1 - arc} ${y1 - 68}, ${
        x2 + arc
      } ${y2 - 68}, ${x2} ${y2}`;
      continue;
    }

    const dx = x1 - x2;
    const ctrl = Math.max(40, dx * 0.48);

    // Gently arc over intermediate nodes if skipping stages along the same horizontal row
    let verticalBow = 0;
    if (
      fromNode &&
      toNode &&
      fromNode.laneId === toNode.laneId &&
      toNode.stage - fromNode.stage > 1 &&
      Math.abs(y1 - y2) < NODE_H * 0.45
    ) {
      const midY = (y1 + y2) / 2;
      const blockedMiddle = analysis.nodes.some((n) => {
        if (
          n.laneId !== fromNode.laneId ||
          n.stage <= fromNode.stage ||
          n.stage >= toNode.stage
        ) {
          return false;
        }
        const p = positions[n.id];
        return p && midY >= p.y - 8 && midY <= p.y + p.h + 8;
      });
      if (blockedMiddle) {
        verticalBow = -56;
      }
    }

    edgePaths[edge.id] = `M ${x1} ${y1} C ${x1 - ctrl} ${
      y1 + verticalBow
    }, ${x2 + ctrl} ${y2 + verticalBow}, ${x2} ${y2}`;
  }

  return { width, height, lanes, stages, positions, edgePaths };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function triggerTextDownload(
  filename: string,
  content: string,
  mimeType: string
) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function getEdgeColor(edge: CriticalPathEdge): string {
  if (edge.isBrokenBlocker) return "#e11d48";
  if (edge.isCritical) return "var(--accent)";
  return "var(--border-strong)";
}

function getNodeBorderStyle(
  node: CriticalPathNode,
  isSelected: boolean
): { stroke: string; strokeWidth: number; glowColor: string | null } {
  if (isSelected) {
    return {
      stroke: "var(--accent)",
      strokeWidth: 2.5,
      glowColor: "var(--accent)",
    };
  }
  if (node.status === "blocked") {
    return {
      stroke: "#e11d48",
      strokeWidth: node.isCritical ? 2.2 : 1.6,
      glowColor: node.isCritical ? "#e11d48" : null,
    };
  }
  if (node.isCritical) {
    if (node.isOverdue && node.status !== "completed") {
      return { stroke: "#d97706", strokeWidth: 2.2, glowColor: "#f59e0b" };
    }
    if (node.status === "completed") {
      return { stroke: "#059669", strokeWidth: 2, glowColor: "#10b981" };
    }
    return { stroke: "var(--accent)", strokeWidth: 2.2, glowColor: "var(--accent)" };
  }
  return {
    stroke: "var(--border-hairline)",
    strokeWidth: 1.3,
    glowColor: null,
  };
}

function StatusNodeIcon({ node }: { node: CriticalPathNode }) {
  if (node.status === "completed") {
    return <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" strokeWidth={2} />;
  }
  if (node.status === "blocked") {
    return <AlertOctagon className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400 shrink-0" strokeWidth={2} />;
  }
  if (node.status === "pause_requested" || node.isOverdue) {
    return <Clock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" strokeWidth={2} />;
  }
  return <PlayCircle className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" strokeWidth={2} />;
}

function buildStandaloneArchifyHtml(
  analysis: EventCriticalPathResult,
  layout: GraphLayout,
  initialIsDark: boolean
): string {
  const nodeMap = new Map(analysis.nodes.map((n) => [n.id, n]));
  const healthBadgeClass =
    analysis.healthStatus === "healthy"
      ? "badge-emerald"
      : analysis.healthStatus === "at_risk"
        ? "badge-amber"
        : "badge-rose";

  const lanesSvg = layout.lanes
    .map((lane, idx) => {
      const pillX = layout.width - RIGHT_RAIL + 8;
      const pillW = RIGHT_RAIL - 20;
      const pillY = lane.y + Math.max(10, (lane.height - 54) / 2);
      return `
        <g>
          <rect x="12" y="${lane.y}" width="${layout.width - 24}" height="${lane.height}" rx="14"
            fill="${idx % 2 === 0 ? "var(--bg-surface)" : "var(--bg-recessed)"}"
            fill-opacity="${idx % 2 === 0 ? "0.72" : "0.55"}"
            stroke="var(--border-hairline)" stroke-width="1" />
          <rect x="${pillX}" y="${pillY}" width="${pillW}" height="54" rx="11"
            fill="var(--bg-surface)" stroke="var(--border-hairline)" stroke-width="1" />
          <circle cx="${pillX + pillW - 14}" cy="${pillY + 20}" r="4.5" fill="${escapeAttr(lane.color)}" />
          <text x="${pillX + pillW - 26}" y="${pillY + 24}" text-anchor="end" font-size="11.5" font-weight="700" fill="var(--ink-primary)">${escapeHtml(lane.label)}</text>
          <text x="${pillX + pillW - 26}" y="${pillY + 41}" text-anchor="end" font-size="10" fill="var(--ink-muted)">${escapeHtml(toPersianDigits(lane.taskCount))} تسک</text>
        </g>
      `;
    })
    .join("\n");

  const stagesSvg = layout.stages
    .map((st) => {
      return `
        <g>
          <line x1="${st.centerX}" y1="${PAD_TOP - 8}" x2="${st.centerX}" y2="${layout.height - PAD_BOTTOM + 8}"
            stroke="var(--border-hairline)" stroke-dasharray="4 4" stroke-width="1" />
          <rect x="${st.centerX - 46}" y="12" width="92" height="28" rx="999"
            fill="${st.hasCritical ? "var(--accent-soft)" : "var(--bg-surface)"}"
            stroke="${st.hasCritical ? "var(--accent)" : "var(--border-hairline)"}" stroke-width="1" />
          <text x="${st.centerX}" y="30" text-anchor="middle" font-size="11" font-weight="700"
            fill="${st.hasCritical ? "var(--accent)" : "var(--ink-muted)"}">مرحله ${escapeHtml(toPersianDigits(st.stage + 1))}</text>
        </g>
      `;
    })
    .join("\n");

  const edgesSvg = analysis.edges
    .map((edge) => {
      const d = layout.edgePaths[edge.id];
      if (!d) return "";
      const color = edge.isBrokenBlocker
        ? "#e11d48"
        : edge.isCritical
          ? "#254edb"
          : "var(--border-strong)";
      const markerId = edge.isBrokenBlocker
        ? "url(#exp-arrow-broken)"
        : edge.isCritical
          ? "url(#exp-arrow-critical)"
          : "url(#exp-arrow-normal)";
      const critClass = edge.isCritical ? "edge-critical" : "edge-noncritical";
      const dash = edge.isCritical ? "9 6" : "4 4";
      const flowClass = edge.isCritical ? "bitok-cp-flow-active" : "";
      const glow = edge.isCritical ? ' filter="url(#exp-glow)"' : "";
      const orb = edge.isCritical
        ? `<g class="cp-orb">
            <circle r="7" fill="${edge.isBrokenBlocker ? "#e11d48" : "var(--accent)"}" opacity="0.25">
              <animateMotion dur="2.3s" repeatCount="indefinite" path="${escapeAttr(d)}" />
            </circle>
            <circle r="3.6" fill="#ffffff" stroke="${edge.isBrokenBlocker ? "#e11d48" : "var(--accent)"}" stroke-width="2">
              <animateMotion dur="2.3s" repeatCount="indefinite" path="${escapeAttr(d)}" />
            </circle>
          </g>`
        : "";

      return `
        <g class="cp-edge ${critClass}" data-from="${escapeAttr(edge.from)}" data-to="${escapeAttr(edge.to)}">
          ${
            edge.isCritical
              ? `<path d="${escapeAttr(d)}" fill="none" stroke="${edge.isBrokenBlocker ? "#e11d48" : "var(--accent)"}" stroke-opacity="0.22" stroke-width="6" stroke-linecap="round"${glow} />`
              : ""
          }
          <path d="${escapeAttr(d)}" fill="none"
            stroke="${edge.isBrokenBlocker ? "#e11d48" : edge.isCritical ? "var(--accent)" : color}"
            stroke-width="${edge.isCritical ? 2.6 : 1.5}"
            stroke-dasharray="${dash}"
            stroke-linecap="round"
            marker-end="${markerId}"
            class="${flowClass}" />
          ${orb}
        </g>
      `;
    })
    .join("\n");

  const nodesSvg = analysis.nodes
    .map((node) => {
      const pos = layout.positions[node.id];
      if (!pos) return "";
      const border = getNodeBorderStyle(node, false);
      const statusMeta = TASK_STATUS_META[node.status];
      const statusColor = statusMeta.dotColor;
      const riskPulse =
        node.isCritical && (node.status === "blocked" || (node.isOverdue && node.status !== "completed"));
      const criticalTag = node.isCritical
        ? `<span class="node-badge-crit">مسیر بحرانی</span>`
        : `<span class="node-badge-slack">شناوری ${escapeHtml(toPersianDigits(node.slack))}</span>`;

      return `
        <g class="cp-node ${node.isCritical ? "node-critical" : "node-noncritical"}" data-node-id="${escapeAttr(node.id)}" style="cursor:pointer;">
          ${
            riskPulse
              ? `<rect x="${pos.x - 4}" y="${pos.y - 4}" width="${pos.w + 8}" height="${pos.h + 8}" rx="15"
                  fill="none" stroke="${node.status === "blocked" ? "#e11d48" : "#f59e0b"}" stroke-width="2" class="bitok-cp-ring-pulse" />`
              : ""
          }
          <rect x="${pos.x}" y="${pos.y}" width="${pos.w}" height="${pos.h}" rx="12"
            fill="var(--bg-surface)" stroke="${border.stroke}" stroke-width="${border.strokeWidth}" />
          <foreignObject x="${pos.x}" y="${pos.y}" width="${pos.w}" height="${pos.h}">
            <div xmlns="http://www.w3.org/1999/xhtml" dir="rtl" class="fo-card">
              <div class="fo-top">
                <span class="fo-bit">
                  <span class="dot" style="background:${escapeAttr(node.bitColor)}"></span>
                  <span class="fo-bit-name">${escapeHtml(node.bitName)}</span>
                </span>
                ${criticalTag}
              </div>
              <div class="fo-title" title="${escapeAttr(node.title)}">${escapeHtml(node.title)}</div>
              <div class="fo-bottom">
                <span class="fo-assignee">${escapeHtml(node.assigneeName ?? "بدون مسئول")}</span>
                <span class="fo-status" style="color:${escapeAttr(statusColor)}">
                  <span class="dot" style="background:${escapeAttr(statusColor)}"></span>
                  ${escapeHtml(statusMeta.shortLabel)}${node.isOverdue && node.status !== "completed" ? " · تأخیر" : ""}
                </span>
              </div>
            </div>
          </foreignObject>
        </g>
      `;
    })
    .join("\n");

  const nodesJson = JSON.stringify(
    analysis.nodes.map((n) => ({
      id: n.id,
      title: n.title,
      bitName: n.bitName,
      bitColor: n.bitColor,
      statusLabel: TASK_STATUS_META[n.status].label,
      assigneeName: n.assigneeName ?? "بدون مسئول",
      isCritical: n.isCritical,
      earliestStart: toPersianDigits(n.earliestStart),
      earliestFinish: toPersianDigits(n.earliestFinish),
      slack: toPersianDigits(n.slack),
      durationDays: toPersianDigits(n.durationDays),
      deadlineLabel: formatRelativeJalali(n.deadline).label,
      blockReason: n.blockReason || n.pauseReason || "",
      prerequisites: n.prerequisites.map((pid) => ({
        id: pid,
        title: nodeMap.get(pid)?.title ?? pid,
      })),
      dependents: n.dependents.map((did) => ({
        id: did,
        title: nodeMap.get(did)?.title ?? did,
      })),
    }))
  ).replace(/<\/script/gi, "<\\/script");

  const summaryCards = analysis.nodes
    .map((n) => {
      const meta = TASK_STATUS_META[n.status];
      return `
        <div class="summary-card" data-focus-id="${escapeAttr(n.id)}">
          <div class="summary-top">
            <span class="summary-title">${escapeHtml(n.title)}</span>
            <span class="${n.isCritical ? "node-badge-crit" : "node-badge-slack"}">
              ${n.isCritical ? "مسیر بحرانی" : `شناوری ${escapeHtml(toPersianDigits(n.slack))} روز`}
            </span>
          </div>
          <div class="summary-meta">
            <span>${escapeHtml(n.bitName)}</span>
            <span>·</span>
            <span>${escapeHtml(n.assigneeName ?? "بدون مسئول")}</span>
            <span>·</span>
            <span style="color:${escapeAttr(meta.dotColor)}">${escapeHtml(meta.label)}</span>
          </div>
          <div class="summary-metrics">
            <span>ES ${escapeHtml(toPersianDigits(n.earliestStart))} → EF ${escapeHtml(toPersianDigits(n.earliestFinish))}</span>
            <span>مدت: ${escapeHtml(toPersianDigits(n.durationDays))} روز</span>
          </div>
        </div>
      `;
    })
    .join("\n");

  return `<!DOCTYPE html>
<html lang="fa" dir="rtl" class="${initialIsDark ? "dark" : ""}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>مسیر بحرانی: ${escapeHtml(analysis.event.name)} | بیتوک Archify</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
  <style>
    :root {
      color-scheme: light;
      --bg-canvas: #f8f7f4;
      --bg-surface: #ffffff;
      --bg-recessed: #f1efea;
      --bg-hover: #eae7e0;
      --border-hairline: #e5e2dc;
      --border-strong: #d1ccc2;
      --ink-primary: #141413;
      --ink-muted: #5c5a55;
      --ink-subtle: #8a867e;
      --accent: #254edb;
      --accent-soft: rgba(37, 78, 219, 0.1);
    }
    .dark {
      color-scheme: dark;
      --bg-canvas: #0b0d12;
      --bg-surface: #13161e;
      --bg-recessed: #191d28;
      --bg-hover: #222736;
      --border-hairline: #232836;
      --border-strong: #32394c;
      --ink-primary: #f3f4f6;
      --ink-muted: #9aa3b2;
      --ink-subtle: #646e82;
      --accent: #5b7fff;
      --accent-soft: rgba(91, 127, 255, 0.16);
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 24px;
      background: var(--bg-canvas);
      color: var(--ink-primary);
      font-family: "Vazirmatn", system-ui, -apple-system, sans-serif;
      font-variant-numeric: tabular-nums;
    }
    .container { max-width: 1280px; margin: 0 auto; display: flex; flex-direction: column; gap: 18px; }
    .header-card, .graph-card, .passport-card {
      background: var(--bg-surface);
      border: 1px solid var(--border-hairline);
      border-radius: 16px;
      padding: 18px 20px;
    }
    .header-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
    .title-group { display: flex; align-items: center; gap: 10px; }
    .event-dot { width: 12px; height: 12px; border-radius: 999px; display: inline-block; }
    h1 { margin: 0; font-size: 20px; font-weight: 800; }
    .desc { margin: 4px 0 0; font-size: 13px; color: var(--ink-muted); }
    .toolbar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .btn {
      height: 34px;
      padding: 0 12px;
      border-radius: 8px;
      border: 1px solid var(--border-hairline);
      background: var(--bg-recessed);
      color: var(--ink-primary);
      font-family: inherit;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    .btn.active { background: var(--accent-soft); border-color: var(--accent); color: var(--accent); }
    .badge {
      display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px;
      border-radius: 999px; font-size: 12px; font-weight: 700; border: 1px solid transparent;
    }
    .badge-emerald { background: rgba(4, 120, 87, 0.12); color: #059669; border-color: rgba(4, 120, 87, 0.28); }
    .badge-amber { background: rgba(180, 83, 9, 0.12); color: #d97706; border-color: rgba(180, 83, 9, 0.28); }
    .badge-rose { background: rgba(190, 18, 60, 0.12); color: #e11d48; border-color: rgba(190, 18, 60, 0.28); }
    .reasons { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
    .reason-pill { font-size: 12px; padding: 5px 10px; border-radius: 10px; background: var(--bg-recessed); color: var(--ink-muted); }
    .svg-wrap { overflow-x: auto; border-radius: 12px; background: var(--bg-canvas); border: 1px solid var(--border-hairline); padding: 10px; }
    svg { display: block; max-width: 100%; height: auto; font-family: "Vazirmatn", system-ui, sans-serif; }
    .fo-card {
      width: 100%; height: 100%; padding: 9px 11px; display: flex; flex-direction: column; justify-content: space-between;
      color: var(--ink-primary); font-family: "Vazirmatn", system-ui, sans-serif;
    }
    .fo-top, .fo-bottom { display: flex; align-items: center; justify-content: space-between; gap: 6px; font-size: 10px; }
    .fo-bit { display: inline-flex; align-items: center; gap: 5px; color: var(--ink-muted); min-width: 0; }
    .fo-bit-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 96px; }
    .dot { width: 7px; height: 7px; border-radius: 999px; flex-shrink: 0; display: inline-block; }
    .fo-title { font-size: 12px; font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .fo-assignee { color: var(--ink-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 105px; }
    .fo-status { display: inline-flex; align-items: center; gap: 4px; font-weight: 600; flex-shrink: 0; }
    .node-badge-crit { background: var(--accent-soft); color: var(--accent); padding: 1px 7px; border-radius: 999px; font-size: 9.5px; font-weight: 700; }
    .node-badge-slack { background: var(--bg-recessed); color: var(--ink-muted); padding: 1px 7px; border-radius: 999px; font-size: 9.5px; font-weight: 600; }
    .is-spotlight .node-noncritical, .is-spotlight .edge-noncritical { opacity: 0.22; }
    .is-still .bitok-cp-flow-active { animation: none !important; }
    .is-still .bitok-cp-ring-pulse { animation: none !important; }
    .is-still .cp-orb { display: none; }
    @keyframes bitok-cp-flow { from { stroke-dashoffset: 28; } to { stroke-dashoffset: 0; } }
    @keyframes bitok-cp-pulse { 0%, 100% { opacity: 0.85; } 50% { opacity: 0.25; } }
    .bitok-cp-flow-active { animation: bitok-cp-flow 1.15s linear infinite; }
    .bitok-cp-ring-pulse { animation: bitok-cp-pulse 1.9s ease-in-out infinite; }
    .passport-card { display: none; }
    .passport-card.open { display: block; }
    .passport-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 10px; margin-top: 12px; }
    .metric-box { background: var(--bg-recessed); border-radius: 10px; padding: 9px 12px; font-size: 12px; }
    .summary-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 12px; }
    .summary-card { background: var(--bg-surface); border: 1px solid var(--border-hairline); border-radius: 12px; padding: 12px 14px; cursor: pointer; }
    .summary-card:hover { border-color: var(--accent); }
    .summary-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 6px; }
    .summary-title { font-size: 13px; font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .summary-meta, .summary-metrics { display: flex; flex-wrap: wrap; gap: 6px; font-size: 11px; color: var(--ink-muted); margin-top: 4px; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header-card">
      <div class="header-row">
        <div>
          <div class="title-group">
            <span class="event-dot" style="background:${escapeAttr(analysis.event.color)}"></span>
            <h1>مسیر بحرانی: ${escapeHtml(analysis.event.name)}</h1>
            <span class="badge ${healthBadgeClass}">سلامت: ${escapeHtml(toPersianDigits(analysis.healthScore))}٪ · ${escapeHtml(analysis.healthLabel)}</span>
          </div>
          ${analysis.event.description ? `<p class="desc">${escapeHtml(analysis.event.description)}</p>` : ""}
        </div>
        <div class="toolbar">
          <button type="button" id="btn-live" class="btn active">حالت زنده (Live)</button>
          <button type="button" id="btn-spotlight" class="btn">فقط مسیر بحرانی</button>
          <button type="button" id="btn-theme" class="btn">تغییر تم روشن/تاریک</button>
        </div>
      </div>
      <div class="reasons">
        ${analysis.healthReasons.map((r) => `<span class="reason-pill">${escapeHtml(r)}</span>`).join("")}
      </div>
    </div>

    <div class="graph-card">
      <div class="svg-wrap" id="graph-root">
        <svg id="cp-svg" viewBox="0 0 ${layout.width} ${layout.height}" width="${layout.width}" height="${layout.height}" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <filter id="exp-glow" x="-25%" y="-25%" width="150%" height="150%">
              <feGaussianBlur stdDeviation="3" result="blur" />
              <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
            </filter>
            <marker id="exp-arrow-critical" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
              <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--accent)" />
            </marker>
            <marker id="exp-arrow-broken" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
              <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#e11d48" />
            </marker>
            <marker id="exp-arrow-normal" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto">
              <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--border-strong)" />
            </marker>
          </defs>
          ${lanesSvg}
          ${stagesSvg}
          ${edgesSvg}
          ${nodesSvg}
        </svg>
      </div>
    </div>

    <div id="passport-card" class="passport-card"></div>

    <div class="summary-grid">
      ${summaryCards}
    </div>
  </div>

  <script>
    (function() {
      var nodes = ${nodesJson};
      var nodeMap = {};
      nodes.forEach(function(n) { nodeMap[n.id] = n; });
      var root = document.getElementById("graph-root");
      var svg = document.getElementById("cp-svg");
      var btnLive = document.getElementById("btn-live");
      var btnSpotlight = document.getElementById("btn-spotlight");
      var btnTheme = document.getElementById("btn-theme");
      var passport = document.getElementById("passport-card");
      var live = true;
      var spotlight = false;

      btnLive.addEventListener("click", function() {
        live = !live;
        root.classList.toggle("is-still", !live);
        btnLive.classList.toggle("active", live);
        btnLive.textContent = live ? "حالت زنده (Live)" : "حالت ثابت (Still)";
        if (svg && typeof svg.pauseAnimations === "function") {
          if (live) svg.unpauseAnimations(); else svg.pauseAnimations();
        }
      });

      btnSpotlight.addEventListener("click", function() {
        spotlight = !spotlight;
        root.classList.toggle("is-spotlight", spotlight);
        btnSpotlight.classList.toggle("active", spotlight);
      });

      btnTheme.addEventListener("click", function() {
        document.documentElement.classList.toggle("dark");
      });

      function esc(v) {
        return String(v || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
      }

      function showNode(id) {
        var n = nodeMap[id];
        if (!n) return;
        passport.classList.add("open");
        passport.innerHTML =
          '<div class="header-row">' +
            '<div><strong>' + esc(n.title) + '</strong> <span class="' + (n.isCritical ? 'node-badge-crit' : 'node-badge-slack') + '">' +
              (n.isCritical ? 'گره مسیر بحرانی' : 'دارای شناوری') + '</span></div>' +
            '<span style="font-size:12px;color:var(--ink-muted)">' + esc(n.bitName) + ' · ' + esc(n.statusLabel) + '</span>' +
          '</div>' +
          '<div class="passport-grid">' +
            '<div class="metric-box">مسئول: <strong>' + esc(n.assigneeName) + '</strong></div>' +
            '<div class="metric-box">ددلاین: <strong>' + esc(n.deadlineLabel) + '</strong></div>' +
            '<div class="metric-box">ES → EF: <strong>' + esc(n.earliestStart) + ' → ' + esc(n.earliestFinish) + '</strong></div>' +
            '<div class="metric-box">شناوری / مدت: <strong>' + esc(n.slack) + ' / ' + esc(n.durationDays) + ' روز</strong></div>' +
          '</div>' +
          (n.blockReason ? '<p style="margin:10px 0 0;font-size:12px;color:#e11d48">توضیح توقف: ' + esc(n.blockReason) + '</p>' : '');
      }

      document.querySelectorAll("[data-node-id]").forEach(function(el) {
        el.addEventListener("click", function() {
          showNode(el.getAttribute("data-node-id"));
        });
      });
      document.querySelectorAll("[data-focus-id]").forEach(function(el) {
        el.addEventListener("click", function() {
          showNode(el.getAttribute("data-focus-id"));
        });
      });
    })();
  </script>
</body>
</html>`;
}

function escapeAttr(value: string): string {
  return escapeHtml(value);
}

export function CriticalPathGraph({
  analysis,
  archifyWorkflow,
  onOpenTask,
  canManageDeps = false,
  availableTasks = [],
  onAddDependency,
  onRemoveDependency,
}: {
  analysis: EventCriticalPathResult;
  archifyWorkflow: Record<string, unknown>;
  onOpenTask: (taskId: string) => void;
  canManageDeps?: boolean;
  availableTasks?: Array<{ id: string; title: string; bitName: string }>;
  onAddDependency?: (fromTaskId: string, toTaskId: string) => Promise<void>;
  onRemoveDependency?: (fromTaskId: string, toTaskId: string) => Promise<void>;
}) {
  const uid = useId().replace(/:/g, "");
  const prefersReducedMotion = useReducedMotion();
  const [isLive, setIsLive] = useState(true);
  const [spotlightOnly, setSpotlightOnly] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [newPrereqForSelected, setNewPrereqForSelected] = useState("");
  const [depBusy, setDepBusy] = useState(false);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  useEffect(() => {
    if (prefersReducedMotion) {
      setIsLive(false);
    }
  }, [prefersReducedMotion]);

  const layout = useMemo(() => computeGraphLayout(analysis), [analysis]);

  const nodeMap = useMemo(
    () => new Map(analysis.nodes.map((n) => [n.id, n])),
    [analysis.nodes]
  );

  // Clear selection if selected node no longer exists after a graph mutation
  useEffect(() => {
    if (selectedNodeId && !nodeMap.has(selectedNodeId)) {
      setSelectedNodeId(null);
    }
  }, [selectedNodeId, nodeMap]);

  const viewportHeight = useMemo(
    () => Math.min(580, Math.max(360, layout.height + 36)),
    [layout.height]
  );

  const fitToViewport = useCallback(() => {
    const el = viewportRef.current;
    if (!el) return;
    const vw = el.clientWidth;
    const vh = el.clientHeight || viewportHeight;
    if (vw <= 0) return;

    const fitZoom = Math.min(
      1.08,
      Math.max(0.45, Math.min((vw - 28) / layout.width, (vh - 20) / layout.height))
    );
    const roundedZoom = Math.round(fitZoom * 100) / 100;
    const centeredX = Math.round((vw - layout.width * roundedZoom) / 2);
    const centeredY = Math.max(10, Math.round((vh - layout.height * roundedZoom) / 2));
    setZoom(roundedZoom);
    setPan({ x: centeredX, y: centeredY });
  }, [layout.width, layout.height, viewportHeight]);

  useEffect(() => {
    fitToViewport();
  }, [fitToViewport]);

  const hoveredRelatedIds = useMemo(() => {
    if (!hoveredNodeId) return null;
    const hovered = nodeMap.get(hoveredNodeId);
    if (!hovered) return null;
    return new Set<string>([
      hovered.id,
      ...hovered.prerequisites,
      ...hovered.dependents,
    ]);
  }, [hoveredNodeId, nodeMap]);

  const selectedNode = selectedNodeId ? nodeMap.get(selectedNodeId) ?? null : null;

  const handleZoomBy = (delta: number) => {
    setZoom((prev) => {
      const next = Math.min(1.85, Math.max(0.4, Math.round((prev + delta) * 100) / 100));
      return next;
    });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest("[data-graph-node='true']")) return;
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      dragRef.current.moved = true;
    }
    setPan({
      x: dragRef.current.origX + dx,
      y: dragRef.current.origY + dy,
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const didMove = dragRef.current.moved;
    dragRef.current.active = false;
    setIsDragging(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (!didMove && !(e.target as HTMLElement).closest("[data-graph-node='true']")) {
      setSelectedNodeId(null);
    }
  };

  const handleExportHtml = () => {
    const isDark =
      typeof document !== "undefined" &&
      document.documentElement.classList.contains("dark");
    const html = buildStandaloneArchifyHtml(analysis, layout, isDark);
    triggerTextDownload(
      `event-${analysis.event.id}-critical-path.html`,
      html,
      "text/html;charset=utf-8"
    );
  };

  const handleExportJson = () => {
    triggerTextDownload(
      `event-${analysis.event.id}.workflow.json`,
      JSON.stringify(archifyWorkflow, null, 2),
      "application/json;charset=utf-8"
    );
  };

  if (analysis.nodes.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] px-6 py-14 text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--bg-recessed)] text-[var(--ink-muted)]">
          <GitBranch className="h-5 w-5" strokeWidth={1.75} />
        </div>
        <h3 className="text-sm font-bold text-[var(--ink-primary)]">
          هنوز تسکی به این رویداد متصل نشده است
        </h3>
        <p className="mt-1.5 text-xs text-[var(--ink-muted)] max-w-md mx-auto leading-5">
          برای ترسیم گراف مسیر بحرانی، حداقل یک تسک فعال را با تگ «{analysis.event.name}» ثبت کنید و وابستگی‌ها را متصل نمایید.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <style>{`
        @keyframes bitok-cp-flow-${uid} {
          from { stroke-dashoffset: 30; }
          to { stroke-dashoffset: 0; }
        }
        @keyframes bitok-cp-ring-${uid} {
          0%, 100% { opacity: 0.9; transform: scale(1); }
          50% { opacity: 0.25; transform: scale(1.03); }
        }
        .bitok-cp-flow-${uid} {
          animation: bitok-cp-flow-${uid} 1.15s linear infinite;
        }
        .bitok-cp-ring-${uid} {
          transform-box: fill-box;
          transform-origin: center;
          animation: bitok-cp-ring-${uid} 1.85s ease-in-out infinite;
        }
      `}</style>

      <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 sm:p-4 space-y-3">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--border-hairline)] pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant={isLive ? "primary" : "secondary"}
              onClick={() => setIsLive((v) => !v)}
            >
              {isLive ? (
                <Pause className="h-3.5 w-3.5" strokeWidth={1.75} />
              ) : (
                <Play className="h-3.5 w-3.5" strokeWidth={1.75} />
              )}
              <span>{isLive ? "جریان زنده (Live)" : "حالت ثابت (Still)"}</span>
            </Button>

            <Button
              type="button"
              size="sm"
              variant={spotlightOnly ? "primary" : "outline"}
              onClick={() => setSpotlightOnly((v) => !v)}
            >
              <Focus className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>فقط مسیر بحرانی</span>
            </Button>

            <div className="inline-flex items-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-0.5">
              <button
                type="button"
                onClick={() => handleZoomBy(0.15)}
                title="بزرگ‌نمایی"
                className="rounded-md p-1.5 text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer"
              >
                <ZoomIn className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
              <span className="px-2 text-[11px] font-semibold text-[var(--ink-primary)] tabular-nums min-w-[44px] text-center">
                {toPersianDigits(Math.round(zoom * 100))}٪
              </span>
              <button
                type="button"
                onClick={() => handleZoomBy(-0.15)}
                title="کوچک‌نمایی"
                className="rounded-md p-1.5 text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer"
              >
                <ZoomOut className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
              <button
                type="button"
                onClick={fitToViewport}
                title="تناسب با صفحه"
                className="rounded-md px-2 py-1 text-[11px] font-medium text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] transition-colors inline-flex items-center gap-1 cursor-pointer"
              >
                <Maximize2 className="h-3 w-3" strokeWidth={1.75} />
                <span className="hidden sm:inline">تناسب</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleExportHtml}
            >
              <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>خروجی Archify HTML</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleExportJson}
            >
              <FileCode2 className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>خروجی Archify JSON</span>
            </Button>
          </div>
        </div>

        {/* Interactive Pan/Zoom SVG Canvas */}
        <div
          ref={viewportRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          style={{ height: `${viewportHeight}px` }}
          className={`relative w-full overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] select-none ${
            isDragging ? "cursor-grabbing" : "cursor-grab"
          }`}
        >
          {/* Subtle grid backdrop */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-45"
            style={{
              backgroundImage:
                "radial-gradient(var(--border-strong) 1px, transparent 1px)",
              backgroundSize: "18px 18px",
            }}
          />

          <div
            dir="ltr"
            style={{
              transform: `translate3d(${pan.x}px, ${pan.y}px, 0)`,
              transformOrigin: "top left",
            }}
            className="absolute top-0 left-0 will-change-transform"
          >
            <svg
              width={Math.round(layout.width * zoom)}
              height={Math.round(layout.height * zoom)}
              viewBox={`0 0 ${layout.width} ${layout.height}`}
              className="overflow-visible"
            >
              <defs>
                <filter
                  id={`${uid}-glow`}
                  x="-25%"
                  y="-25%"
                  width="150%"
                  height="150%"
                >
                  <feGaussianBlur stdDeviation="3.2" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>

                <marker
                  id={`${uid}-arrow-critical`}
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto"
                >
                  <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--accent)" />
                </marker>

                <marker
                  id={`${uid}-arrow-broken`}
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto"
                >
                  <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#e11d48" />
                </marker>

                <marker
                  id={`${uid}-arrow-normal`}
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="5.5"
                  markerHeight="5.5"
                  orient="auto"
                >
                  <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--border-strong)" />
                </marker>
              </defs>

              {/* Swimlanes */}
              {layout.lanes.map((lane, idx) => {
                const pillX = layout.width - RIGHT_RAIL + 8;
                const pillW = RIGHT_RAIL - 20;
                const pillY = lane.y + Math.max(10, (lane.height - 54) / 2);
                return (
                  <g key={lane.id}>
                    <rect
                      x={12}
                      y={lane.y}
                      width={layout.width - 24}
                      height={lane.height}
                      rx={14}
                      fill={
                        idx % 2 === 0
                          ? "var(--bg-surface)"
                          : "var(--bg-recessed)"
                      }
                      fillOpacity={idx % 2 === 0 ? 0.78 : 0.6}
                      stroke="var(--border-hairline)"
                      strokeWidth={1}
                    />
                    <rect
                      x={pillX}
                      y={pillY}
                      width={pillW}
                      height={54}
                      rx={11}
                      fill="var(--bg-surface)"
                      stroke="var(--border-hairline)"
                      strokeWidth={1}
                    />
                    <circle
                      cx={pillX + pillW - 14}
                      cy={pillY + 19}
                      r={4.5}
                      fill={lane.color}
                    />
                    <text
                      x={pillX + pillW - 25}
                      y={pillY + 23}
                      textAnchor="end"
                      fontSize={11.5}
                      fontWeight={700}
                      fill="var(--ink-primary)"
                    >
                      {lane.label}
                    </text>
                    <text
                      x={pillX + pillW - 25}
                      y={pillY + 41}
                      textAnchor="end"
                      fontSize={10}
                      fill="var(--ink-muted)"
                    >
                      {toPersianDigits(lane.taskCount)} تسک
                    </text>
                  </g>
                );
              })}

              {/* Stage column guides & headers (Right = Stage 1 -> Left = MaxStage) */}
              {layout.stages.map((st) => (
                <g key={st.stage}>
                  <line
                    x1={st.centerX}
                    y1={PAD_TOP - 8}
                    x2={st.centerX}
                    y2={layout.height - PAD_BOTTOM + 8}
                    stroke="var(--border-hairline)"
                    strokeDasharray="4 4"
                    strokeWidth={1}
                  />
                  <rect
                    x={st.centerX - 46}
                    y={12}
                    width={92}
                    height={28}
                    rx={999}
                    fill={
                      st.hasCritical
                        ? "var(--accent-soft)"
                        : "var(--bg-surface)"
                    }
                    stroke={
                      st.hasCritical
                        ? "var(--accent)"
                        : "var(--border-hairline)"
                    }
                    strokeWidth={1}
                  />
                  <text
                    x={st.centerX}
                    y={30}
                    textAnchor="middle"
                    fontSize={11}
                    fontWeight={700}
                    fill={
                      st.hasCritical ? "var(--accent)" : "var(--ink-muted)"
                    }
                  >
                    مرحله {toPersianDigits(st.stage + 1)}
                  </text>
                </g>
              ))}

              {/* Edges */}
              {analysis.edges.map((edge) => {
                const d = layout.edgePaths[edge.id];
                if (!d) return null;

                const isIncidentToHover =
                  hoveredNodeId !== null &&
                  (edge.from === hoveredNodeId || edge.to === hoveredNodeId);

                let opacity = 1;
                if (hoveredNodeId !== null) {
                  opacity = isIncidentToHover ? 1 : 0.2;
                } else if (spotlightOnly && !edge.isCritical) {
                  opacity = 0.22;
                }

                const strokeColor = getEdgeColor(edge);
                const markerId = edge.isBrokenBlocker
                  ? `url(#${uid}-arrow-broken)`
                  : edge.isCritical
                    ? `url(#${uid}-arrow-critical)`
                    : `url(#${uid}-arrow-normal)`;

                return (
                  <g
                    key={edge.id}
                    style={{
                      opacity,
                      transition: "opacity 180ms ease",
                    }}
                  >
                    {edge.isCritical && isLive && (
                      <path
                        d={d}
                        fill="none"
                        stroke={edge.isBrokenBlocker ? "#e11d48" : "var(--accent)"}
                        strokeOpacity={0.22}
                        strokeWidth={6}
                        strokeLinecap="round"
                        filter={`url(#${uid}-glow)`}
                      />
                    )}
                    <path
                      d={d}
                      fill="none"
                      stroke={strokeColor}
                      strokeWidth={
                        isIncidentToHover
                          ? 2.8
                          : edge.isCritical
                            ? 2.5
                            : 1.55
                      }
                      strokeDasharray={
                        edge.isCritical ? "9 6" : "4 4"
                      }
                      strokeLinecap="round"
                      markerEnd={markerId}
                      className={
                        isLive && edge.isCritical
                          ? `bitok-cp-flow-${uid}`
                          : undefined
                      }
                    />
                    {isLive && edge.isCritical && (
                      <g pointerEvents="none">
                        <circle
                          r={7}
                          fill={edge.isBrokenBlocker ? "#e11d48" : "var(--accent)"}
                          opacity={0.26}
                        >
                          <animateMotion
                            dur="2.2s"
                            repeatCount="indefinite"
                            path={d}
                          />
                        </circle>
                        <circle
                          r={3.8}
                          fill="#ffffff"
                          stroke={
                            edge.isBrokenBlocker ? "#e11d48" : "var(--accent)"
                          }
                          strokeWidth={2}
                        >
                          <animateMotion
                            dur="2.2s"
                            repeatCount="indefinite"
                            path={d}
                          />
                        </circle>
                      </g>
                    )}
                  </g>
                );
              })}

              {/* Interactive Task Nodes */}
              {analysis.nodes.map((node) => {
                const pos = layout.positions[node.id];
                if (!pos) return null;

                const isSelected = selectedNodeId === node.id;
                const isHovered = hoveredNodeId === node.id;
                const border = getNodeBorderStyle(node, isSelected);
                const statusMeta = TASK_STATUS_META[node.status];
                const isRiskPulse =
                  isLive &&
                  node.isCritical &&
                  (node.status === "blocked" ||
                    (node.isOverdue && node.status !== "completed"));

                let nodeOpacity = 1;
                if (hoveredRelatedIds) {
                  nodeOpacity = hoveredRelatedIds.has(node.id) ? 1 : 0.36;
                } else if (spotlightOnly && !node.isCritical) {
                  nodeOpacity = 0.22;
                }

                return (
                  <g
                    key={node.id}
                    data-graph-node="true"
                    onMouseEnter={() => setHoveredNodeId(node.id)}
                    onMouseLeave={() =>
                      setHoveredNodeId((prev) =>
                        prev === node.id ? null : prev
                      )
                    }
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedNodeId(node.id);
                    }}
                    style={{
                      opacity: nodeOpacity,
                      transition: "opacity 180ms ease",
                      cursor: "pointer",
                    }}
                  >
                    {isRiskPulse && (
                      <rect
                        x={pos.x - 4}
                        y={pos.y - 4}
                        width={pos.w + 8}
                        height={pos.h + 8}
                        rx={15}
                        fill="none"
                        stroke={
                          node.status === "blocked" ? "#e11d48" : "#f59e0b"
                        }
                        strokeWidth={2}
                        className={`bitok-cp-ring-${uid}`}
                      />
                    )}

                    {isSelected && (
                      <rect
                        x={pos.x - 4}
                        y={pos.y - 4}
                        width={pos.w + 8}
                        height={pos.h + 8}
                        rx={15}
                        fill="none"
                        stroke="var(--accent)"
                        strokeOpacity={0.35}
                        strokeWidth={4}
                      />
                    )}

                    <rect
                      x={pos.x}
                      y={pos.y}
                      width={pos.w}
                      height={pos.h}
                      rx={12}
                      fill="var(--bg-surface)"
                      stroke={
                        isHovered && !isSelected
                          ? "var(--accent)"
                          : border.stroke
                      }
                      strokeWidth={isHovered && !isSelected ? 2 : border.strokeWidth}
                    />

                    <foreignObject
                      x={pos.x}
                      y={pos.y}
                      width={pos.w}
                      height={pos.h}
                    >
                      <div
                        dir="rtl"
                        className="flex h-full w-full flex-col justify-between px-3 py-2.5 text-[var(--ink-primary)]"
                      >
                        {/* Top metadata */}
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="inline-flex items-center gap-1.5 min-w-0">
                            <span
                              className="h-2 w-2 rounded-full shrink-0"
                              style={{ backgroundColor: node.bitColor }}
                            />
                            <span className="truncate text-[10px] font-medium text-[var(--ink-muted)]">
                              {node.bitName}
                            </span>
                          </span>

                          {node.isCritical ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[9.5px] font-bold text-[var(--accent)] shrink-0">
                              بحرانی
                            </span>
                          ) : (
                            <span className="inline-flex items-center rounded-full bg-[var(--bg-recessed)] px-2 py-0.5 text-[9.5px] font-medium text-[var(--ink-muted)] tabular-nums shrink-0">
                              شناوری {toPersianDigits(node.slack)}
                            </span>
                          )}
                        </div>

                        {/* Title */}
                        <div
                          title={node.title}
                          className="truncate text-xs font-bold text-[var(--ink-primary)] leading-snug"
                        >
                          {node.title}
                        </div>

                        {/* Bottom metadata */}
                        <div className="flex items-center justify-between gap-1.5 text-[10px]">
                          <span className="truncate text-[var(--ink-muted)]">
                            {node.assigneeName ?? "بدون مسئول"}
                          </span>
                          <span className="inline-flex items-center gap-1 font-semibold shrink-0 tabular-nums">
                            <StatusNodeIcon node={node} />
                            <span style={{ color: statusMeta.dotColor }}>
                              {statusMeta.shortLabel}
                            </span>
                            {node.isOverdue && node.status !== "completed" && (
                              <span className="text-rose-600 dark:text-rose-400">
                                · تأخیر
                              </span>
                            )}
                          </span>
                        </div>
                      </div>
                    </foreignObject>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Direction hint pill inside viewport */}
          <div className="pointer-events-none absolute bottom-2.5 left-3 inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)]/90 px-2.5 py-1 text-[10px] text-[var(--ink-muted)] backdrop-blur-xs">
            <span>جریان وابستگی: راست به چپ</span>
            <ArrowLeft className="h-3 w-3" strokeWidth={1.75} />
          </div>
        </div>

        {/* Legend Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--ink-muted)]">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-5 rounded-full bg-[var(--accent)]" />
              <span>مسیر بحرانی</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-5 rounded-full bg-rose-600" />
              <span>وابستگی متوقف‌شده</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-5 border-t border-dashed border-[var(--border-strong)]" />
              <span>کارهای قابل انعطاف</span>
            </span>
          </div>
        </div>
      </div>

      {/* Inline Archify Semantic Passport */}
      {selectedNode ? (
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-0.5 text-[11px] font-medium">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: selectedNode.bitColor }}
                  />
                  <span>{selectedNode.bitName}</span>
                </span>
                <Badge className={TASK_STATUS_META[selectedNode.status].pillClass}>
                  {TASK_STATUS_META[selectedNode.status].label}
                </Badge>
                <Badge className={PRIORITY_META[selectedNode.priority].pillClass}>
                  اولویت {PRIORITY_META[selectedNode.priority].label}
                </Badge>
                {selectedNode.isCritical ? (
                  <Badge className="bg-[var(--accent-soft)] border-[var(--accent)]/40 text-[var(--accent)]">
                    مسیر اصلی رویداد
                  </Badge>
                ) : (
                  <Badge className="bg-[var(--bg-recessed)] border-[var(--border-hairline)] text-[var(--ink-muted)]">
                    قابل انعطاف
                  </Badge>
                )}
              </div>
              <h3 className="text-base font-bold text-[var(--ink-primary)]">
                {selectedNode.title}
              </h3>
              <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--ink-muted)] tabular-nums">
                <span>
                  مسئول:{" "}
                  <strong className="text-[var(--ink-primary)] font-semibold">
                    {selectedNode.assigneeName ?? "بدون مسئول"}
                  </strong>
                </span>
                <span>·</span>
                <span>
                  ددلاین:{" "}
                  <strong
                    className={`font-semibold ${
                      selectedNode.isOverdue && selectedNode.status !== "completed"
                        ? "text-rose-600 dark:text-rose-400"
                        : "text-[var(--ink-primary)]"
                    }`}
                  >
                    {formatRelativeJalali(selectedNode.deadline).label}
                  </strong>
                  {selectedNode.deadline && (
                    <span className="text-[var(--ink-subtle)] mr-1">
                      ({formatJalali(selectedNode.deadline, "short")})
                    </span>
                  )}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Button
                type="button"
                size="sm"
                onClick={() => onOpenTask(selectedNode.id)}
              >
                <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>مشاهده و ویرایش تسک</span>
              </Button>
              <button
                type="button"
                onClick={() => setSelectedNodeId(null)}
                aria-label="بستن شناسنامه"
                className="rounded-lg p-1.5 text-[var(--ink-muted)] hover:bg-[var(--bg-recessed)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>
          </div>

          {/* Blocker / Pause Reason */}
          {(selectedNode.blockReason || selectedNode.pauseReason) && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50/70 dark:bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-800 dark:text-rose-200">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" strokeWidth={1.75} />
              <div className="space-y-0.5">
                <div className="font-bold">
                  {selectedNode.status === "blocked" ? "دلیل توقف تسک:" : "توضیح وقفه:"}
                </div>
                <p className="leading-5">
                  {selectedNode.blockReason || selectedNode.pauseReason}
                </p>
              </div>
            </div>
          )}

          {/* Prerequisites & Dependents Navigation + Inline Editing */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1 border-t border-[var(--border-hairline)]">
            <div className="space-y-2.5">
              <div className="text-xs font-semibold text-[var(--ink-primary)]">
                منتظرِ کدام کارهاست؟ (پیش‌نیازها)
              </div>
              {selectedNode.prerequisites.length === 0 ? (
                <div className="text-xs text-[var(--ink-subtle)]">
                  بدون پیش‌نیاز — همین الان می‌تواند انجام شود
                </div>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {selectedNode.prerequisites.map((pid) => {
                    const pNode = nodeMap.get(pid);
                    if (!pNode) return null;
                    return (
                      <div
                        key={pid}
                        className="inline-flex items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs"
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedNodeId(pid)}
                          className="inline-flex items-center gap-1.5 font-medium text-[var(--ink-primary)] hover:text-[var(--accent)] transition-colors cursor-pointer"
                        >
                          <span
                            className="h-2 w-2 rounded-full shrink-0"
                            style={{
                              backgroundColor:
                                TASK_STATUS_META[pNode.status].dotColor,
                            }}
                          />
                          <span className="truncate max-w-[160px]">
                            {pNode.title}
                          </span>
                        </button>
                        {canManageDeps && onRemoveDependency && (
                          <button
                            type="button"
                            disabled={depBusy}
                            onClick={async () => {
                              setDepBusy(true);
                              try {
                                await onRemoveDependency(pid, selectedNode.id);
                              } finally {
                                setDepBusy(false);
                              }
                            }}
                            title="حذف این پیش‌نیاز"
                            className="rounded-full p-0.5 text-[var(--ink-muted)] hover:bg-rose-500/15 hover:text-rose-600 cursor-pointer"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {canManageDeps && onAddDependency && (
                <div className="flex items-center gap-2 pt-1">
                  <div className="flex-1 min-w-0">
                    <SearchableTaskSelect
                      ariaLabel="افزودن پیش‌نیاز برای این تسک"
                      placeholder="+ جستجو و انتخاب پیش‌نیاز..."
                      compact
                      disabled={depBusy}
                      value={newPrereqForSelected}
                      onChange={setNewPrereqForSelected}
                      tasks={availableTasks}
                      excludeIds={[selectedNode.id, ...selectedNode.prerequisites]}
                    />
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!newPrereqForSelected || depBusy}
                    onClick={async () => {
                      if (!newPrereqForSelected) return;
                      setDepBusy(true);
                      try {
                        await onAddDependency(
                          newPrereqForSelected,
                          selectedNode.id
                        );
                        setNewPrereqForSelected("");
                      } finally {
                        setDepBusy(false);
                      }
                    }}
                  >
                    ثبت
                  </Button>
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              <div className="text-xs font-semibold text-[var(--ink-primary)]">
                چه کارهایی منتظرِ این تسک هستند؟
              </div>
              {selectedNode.dependents.length === 0 ? (
                <div className="text-xs text-[var(--ink-subtle)]">
                  کار دیگری منتظر این مرحله نیست
                </div>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {selectedNode.dependents.map((did) => {
                    const dNode = nodeMap.get(did);
                    if (!dNode) return null;
                    return (
                      <button
                        key={did}
                        type="button"
                        onClick={() => setSelectedNodeId(did)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs font-medium text-[var(--ink-primary)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors cursor-pointer"
                      >
                        <span
                          className="h-2 w-2 rounded-full shrink-0"
                          style={{
                            backgroundColor:
                              TASK_STATUS_META[dNode.status].dotColor,
                          }}
                        />
                        <span className="truncate max-w-[180px]">
                          {dNode.title}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : analysis.nextCriticalTask ? (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setSelectedNodeId(analysis.nextCriticalTask!.id)}
            className="text-xs font-semibold text-[var(--accent)] hover:underline cursor-pointer"
          >
            گلوگاه بعدی: {analysis.nextCriticalTask.title}
          </button>
        </div>
      ) : null}
    </div>
  );
}
