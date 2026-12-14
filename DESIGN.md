---
name: "Bitok Task Manager"
description: "Persian RTL Frontstage/Backstage Drill-Down Operate system for student associations"
colors:
  warm-stone-canvas: "#f8f7f4"
  surface-paper: "#ffffff"
  stone-recessed: "#f1efea"
  stone-hover: "#eae7e0"
  border-hairline: "#e5e2dc"
  border-strong: "#d1ccc2"
  ink-charcoal: "#141413"
  ink-muted: "#5c5a55"
  ink-subtle: "#8a867e"
  cobalt-action: "#254edb"
  cobalt-hover: "#1d40b8"
  cobalt-soft: "#eef2ff"
  obsidian-canvas: "#0f1115"
  obsidian-surface: "#161920"
  obsidian-recessed: "#1c2029"
  obsidian-border: "#272c37"
  status-amber: "#b45309"
  status-crimson: "#be123c"
  status-emerald: "#047857"
  status-stone: "#57534e"
typography:
  display:
    fontFamily: "Vazirmatn, system-ui, sans-serif"
    fontSize: "1.625rem"
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: "0em"
    fontFeature: "tnum"
  headline:
    fontFamily: "Vazirmatn, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 700
    lineHeight: 1.35
    letterSpacing: "0em"
  title:
    fontFamily: "Vazirmatn, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 700
    lineHeight: 1.4
    letterSpacing: "0em"
  body:
    fontFamily: "Vazirmatn, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.6
    letterSpacing: "0em"
  label:
    fontFamily: "Vazirmatn, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "0em"
rounded:
  md: "8px"
  lg: "12px"
  xl: "16px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
components:
  button-primary:
    backgroundColor: "{colors.cobalt-action}"
    textColor: "{colors.surface-paper}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "8px 14px"
    height: "36px"
  button-primary-hover:
    backgroundColor: "{colors.cobalt-hover}"
  button-secondary:
    backgroundColor: "{colors.stone-recessed}"
    textColor: "{colors.ink-charcoal}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "8px 14px"
    height: "36px"
  badge-status:
    backgroundColor: "{colors.cobalt-soft}"
    textColor: "{colors.cobalt-action}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "2px 8px"
  input-field:
    backgroundColor: "{colors.warm-stone-canvas}"
    textColor: "{colors.ink-charcoal}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "0 12px"
    height: "36px"
  drawer-panel:
    backgroundColor: "{colors.surface-paper}"
    textColor: "{colors.ink-charcoal}"
    padding: "16px 20px"
  kpi-pulse-strip:
    backgroundColor: "{colors.surface-paper}"
    textColor: "{colors.ink-charcoal}"
    rounded: "{rounded.xl}"
    padding: "20px"
---

# Design System: Bitok Task Manager

<!-- impeccable:design-map -->
Name: Bitok Task Manager
Colors: primary: cobalt-action #254edb; neutral: warm-stone-canvas #f8f7f4; semantic: status-amber #b45309; neutral: surface-paper #ffffff; neutral: stone-recessed #f1efea (+2 more in the sidecar)
Fonts: Vazirmatn (display, headline, title, body, label)
Type sizes: display 1.625rem, headline 1.25rem, title 0.875rem, body 0.8125rem, label 0.75rem
Spacing: xs 4px, sm 8px, md 16px, lg 24px
Radius: md 8px, lg 12px, xl 16px, full 9999px
North Star: "Frontstage Calm, Backstage Depth"
Rules:
- The Restrained Signal Rule. Reserve saturated color strictly for primary actions, status pills, Bit dots, and chart series; never paint large inactive containers with loud accents.
- The Hairline Over Shadow Rule. Separate sibling regions and pulse segments with 1px hairline dividers (`--border-hairline`) and tonal step shifts (`canvas` -> `recessed` -> `surface`) rather than heavy drop shadows.
Elevation:
- Soft Surface Shadow: 0 2px 10px -2px rgba(20,20,19,0.05), 0 1px 3px 0 rgba(20,20,19,0.04)
- Drawer Overlay Shadow: -12px 0 36px -8px rgba(20,20,19,0.12)
Don't:
- Don't place one-sided colored accent bars (`border-r-4`) on rounded containers; use full borders, status pills, or leading dot/icon markers instead.
- Don't nest cards inside cards, add eyebrow/kicker labels above headings, or use emoji characters as UI icons.
- Don't expose individual member workload charts or `Overloaded` indicators to non-manager roles (`association_member`, `mentor`, `bit_member`).
- Don't render centered loading spinners in place of skeleton placeholders (`DashboardSkeleton`).
Do:
- Do keep primary signals calm in the Frontstage and move detailed checklists, dependency graphs, and deep breakdowns into Backstage drawers and tabs.
- Do enforce structured categories and written reasons whenever transitioning a task to `blocked`, `pause_requested`, or `cancelled`.
- Do use `Vazirmatn` with `tabular-nums` and native Jalali relative formatting (`امروز`، `فردا`، `۲ روز گذشته`) on every date and metric.
- Do respect `<MotionConfig reducedMotion="user">` and keep UI transitions brisk (`150ms–240ms`).
Components (5): Primary Button, Secondary Button, Status Badge, Quick Task Input, KPI Pulse Strip
Map: src/components/ui/button.tsx
Map: src/components/ui/badge.tsx
Map: src/components/ui/jalali-date-picker.tsx
Map: src/components/ui/drawer.tsx
Map: src/components/layout/sidebar.tsx
Map: src/components/dashboard/kpi-pulse-strip.tsx
Full: .impeccable/design-full.md (read a section when you need its detail)
