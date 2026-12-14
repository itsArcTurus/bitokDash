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

## Overview

**Creative North Star: "Frontstage Calm, Backstage Depth"**

Bitok is an Operate-mode Persian RTL coordination instrument designed for student associations and specialized teams (Bits). Its visual philosophy separates immediate operational signals from deep analytical inspection: primary concerns (KPI Pulse, Action Radar, Bit Health, and Weekly Velocity) sit cleanly on a quiet Warm-Stone Daylight surface (or Obsidian Studio in dark mode), while secondary concerns—member workload, bottleneck root-cause chains, event progress, activity heatmaps, subtask checklists, and dependency graphs—slide in smoothly on demand through drill-down drawers and backstage tabs.

Motion acts strictly as spatial and state feedback (`150ms–240ms` crisp Framer Motion springs under `MotionConfig reducedMotion="user"`), paired with optimistic updates so every task completion, inline assignee edit, and Kanban drop feels instantaneous. Decorative clutter—kicker eyebrows, gradient text, nested cards, one-sided colored border bars, and emoji UI icons—is strictly rejected in favor of crisp hairline borders, `lucide-react` icons, and tabular Persian numerals.

**Key Characteristics:**
- Warm-Stone Daylight (`#f8f7f4`) default canvas paired with a first-class Obsidian (`#0f1115`) dark theme.
- Restrained cobalt primary accent (`#254edb` light / `#4f74ff` dark) reserved for primary actions, active selections, and focus states.
- Progressive disclosure via left-edge RTL slide-over drawers and `layoutId`-animated backstage tabs.
- Consistent `Vazirmatn` typography with `tabular-nums` on every metric, date, and counter.

## Colors

A restrained neutral stone palette with a single cobalt primary accent and high-contrast semantic status tones.

### Primary
- **Cobalt Action** (`#254edb` / dark `#4f74ff`): Primary buttons, active navigation indicators, `layoutId` pills, focus rings, and interactive chart series.
- **Cobalt Hover** (`#1d40b8`): Hover state on primary buttons and interactive links.
- **Cobalt Soft** (`#eef2ff` / dark `#1a2542`): Active filter pills, selected association chips, and unread notification tint.

### Neutral
- **Warm Stone Canvas** (`#f8f7f4` / dark `#0f1115`): Root application background.
- **Surface Paper** (`#ffffff` / dark `#161920`): Primary cards, table containers, topbar, and slide-over drawers.
- **Stone Recessed** (`#f1efea` / dark `#1c2029`): Left-anchored RTL sidebar, Kanban columns, table headers, and backstage tab containers.
- **Hairline Border** (`#e5e2dc` / dark `#272c37`): 1px structural dividers separating regions and pulse strip cells.
- **Ink Charcoal** (`#141413` / dark `#f3f4f6`): Primary headings, task titles, and numeric KPIs.
- **Ink Muted** (`#5c5a55` / dark `#9ca3af`): Metadata, descriptions, secondary labels, and inactive tabs.

### Semantic Status
- **Status Amber** (`#b45309`): Pending Pause/Withdraw requests (`درخواست وقفه / انصراف`) and soon-due deadline cues.
- **Status Crimson** (`#be123c`): Blocked tasks (`متوقف‌شده`), overdue badges (`عقب‌افتاده`), and dependency bottlenecks.
- **Status Emerald** (`#047857`): Completed tasks (`تکمیل‌شده`), cleared-blocker resume actions, and velocity completion series.
- **Status Stone** (`#57534e`): Cancelled tasks (`لغوشده`) and archived terms.

### Named Rules
**The Restrained Signal Rule.** Reserve saturated color strictly for primary actions, status pills, Bit dots, and chart series; never paint large inactive containers with loud accents.

## Typography

**Display / Body / Label Fonts:** `Vazirmatn, system-ui, -apple-system, sans-serif` loaded via `next/font/google` (`--font-vazirmatn`), carrying both Arabic/Persian script and Latin technical labels in one disciplined voice.

### Hierarchy
- **Display** (`700`, `1.625rem` / `26px`, `line-height: 1.3`, `tabular-nums`): KPI Pulse figures and primary dashboard totals.
- **Headline** (`700`, `1.25rem` / `20px`, `line-height: 1.35`): Page titles (`نمای کلی انجمن`, `فضای کار تسک‌ها`).
- **Title** (`700`, `0.875rem` / `14px`, `line-height: 1.4`): Section cards, modal/drawer headers, and Bit titles.
- **Body** (`400`, `0.8125rem` / `13px`, `line-height: 1.6`): Task descriptions, comments, and readable prose.
- **Label** (`500`, `0.75rem` / `12px`, `line-height: 1.4`): Table cells, Kanban cards, navigation items, buttons, and metadata badges.

## Layout

Right-to-left (`dir="rtl"`) persistent shell combining a fixed-width `256px` (`w-64`) recessed sidebar on desktop (slide-over drawer on mobile), a sticky `56px` (`h-14`) topbar, and a `1440px` max-width fluid content canvas with `20px–28px` padding and `20px–24px` vertical section rhythm. Responsive breakpoints follow Tailwind defaults (`sm: 640px`, `md: 768px`, `lg: 1024px`) with horizontal scroll containers on the 5-column Kanban board and data tables at narrow widths.

## Elevation & Depth

Tonal surface separation plus 1px hairline borders (`--border-hairline`) carry primary structural hierarchy; shadows are reserved strictly for elevated overlays:
- **Soft Surface Shadow** (`0 2px 10px -2px rgba(20,20,19,0.05), 0 1px 3px 0 rgba(20,20,19,0.04)`): Applied to floating task cards while dragging (`@dnd-kit`) and quick action bars.
- **Drawer Overlay Shadow** (`-12px 0 36px -8px rgba(20,20,19,0.12)`): Applied to left-edge RTL slide-over Task Detail and Drill-Down drawers.

### Named Rules
**The Hairline Over Shadow Rule.** Separate sibling regions and pulse segments with 1px hairline dividers (`--border-hairline`) and tonal step shifts (`canvas` -> `recessed` -> `surface`) rather than heavy drop shadows.

## Shapes

Consistent crisp corners tuned to Operate density:
- **Standard Controls (`8px` / `rounded-lg`)**: Buttons, form inputs, select dropdowns, and compact badges.
- **Interactive Cards (`12px` / `rounded-xl`)**: Kanban cards, comment boxes, subtask rows, and sidebar pills.
- **Primary Containers (`16px` / `rounded-2xl`)**: Dashboard sections, KPI Pulse Strip, Kanban columns, modals, and tables.
- **Status & Tag Pills (`9999px` / `rounded-full`)**: Status badges, filter chips, and user avatars.

## Components

Every component enforces `strokeWidth={1.75}` `lucide-react` icons and consistent `150ms` transitions across hover, focus-visible, active, and disabled states.

- **Buttons (`src/components/ui/button.tsx`)**: Five uniform variants (`primary`, `secondary`, `outline`, `ghost`, `danger`) across `sm` (`32px`), `md` (`36px`), and `lg` (`40px`) heights with `8px` radius and 2px focus-visible cobalt outline.
- **Status & Priority Badges (`src/components/ui/badge.tsx`)**: Full-pill semantic containers pairing a soft tint background, 1px tinted border, and high-contrast ink (`whitespace-nowrap`).
- **Inputs & Jalali Date Picker (`src/components/ui/jalali-date-picker.tsx`)**: `36px` (`h-9`) bordered fields on `--bg-canvas` transitioning to `--accent` border on focus, with a Saturday-first Shamsi calendar popover.
- **Slide-Over Drawers & Modals (`src/components/ui/drawer.tsx`, `modal.tsx`)**: Left-edge RTL drawers (`max-w-2xl`) and centered modals with `Escape` key dismissal, backdrop dimming, and Framer Motion spring entry (`stiffness: 400–440`).
- **Navigation Shell (`src/components/layout/sidebar.tsx`, `topbar.tsx`)**: Recessed sidebar with `layoutId` active pill, association/term switchers, `Ctrl+K` Command Palette, notification bell popover, and print-hidden (`.no-print`) utility.
- **Signature Component — KPI Pulse Strip (`src/components/dashboard/kpi-pulse-strip.tsx`)**: Unified 4-segment hairline-divided metric bar (`16px` radius) where each cell acts as a direct drill-down trigger into underlying tasks.

## Do's and Don'ts

### Do:
- **Do** keep primary signals calm in the Frontstage and move detailed checklists, dependency graphs, and deep breakdowns into Backstage drawers and tabs.
- **Do** enforce structured categories and written reasons whenever transitioning a task to `blocked`, `pause_requested`, or `cancelled`.
- **Do** use `Vazirmatn` with `tabular-nums` and native Jalali relative formatting (`امروز`، `فردا`، `۲ روز گذشته`) on every date and metric.
- **Do** respect `<MotionConfig reducedMotion="user">` and keep UI transitions brisk (`150ms–240ms`).

### Don't:
- **Don't** place one-sided colored accent bars (`border-r-4`) on rounded containers; use full borders, status pills, or leading dot/icon markers instead.
- **Don't** nest cards inside cards, add eyebrow/kicker labels above headings, or use emoji characters as UI icons.
- **Don't** expose individual member workload charts or `Overloaded` indicators to non-manager roles (`association_member`, `mentor`, `bit_member`).
- **Don't** render centered loading spinners in place of skeleton placeholders (`DashboardSkeleton`).
