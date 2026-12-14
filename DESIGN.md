# Design System — Bitok Frontstage / Backstage Operate World

## Mode & Atmosphere
- **Impeccable Mode:** `Operate`
- **Thesis:** *Frontstage Calm, Backstage Depth* — Primary operational signals (open pulse, urgent attention queue, bit health, weekly velocity) live on a calm Warm-Stone canvas; deep analytical charts, member workload, bottleneck root causes, subtask checklists, and dependency chains stay tucked in the backstage and glide into view via drill-down drawers and segmented tabs.

## Color System

### Light Mode (Default — Crisp Warm-Stone Daylight)
- `--bg-canvas`: `#F8F7F4`
- `--bg-surface`: `#FFFFFF`
- `--bg-recessed`: `#F1EFEA`
- `--bg-hover`: `#EAE7E0`
- `--border-hairline`: `#E5E2DC`
- `--border-strong`: `#D1CCC2`
- `--ink-primary`: `#141413`
- `--ink-muted`: `#5C5A55`
- `--ink-subtle`: `#8A867E`
- `--accent`: `#254EDB`
- `--accent-soft`: `#EEF2FF`

### Dark Mode (Obsidian Studio)
- `--bg-canvas`: `#0F1115`
- `--bg-surface`: `#161920`
- `--bg-recessed`: `#1C2029`
- `--bg-hover`: `#242935`
- `--border-hairline`: `#272C37`
- `--border-strong`: `#363D4D`
- `--ink-primary`: `#F3F4F6`
- `--ink-muted`: `#9CA3AF`
- `--ink-subtle`: `#6B7280`
- `--accent`: `#4F74FF`
- `--accent-soft`: `#1A2542`

### Semantic Status Vocabulary
- `in_progress`: Cobalt `#254EDB` / `#4F74FF`, soft tint
- `pause_requested`: Amber `#B45309` / `#F59E0B`, soft amber tint
- `blocked`: Crimson `#BE123C` / `#FB7185`, soft rose tint
- `completed`: Emerald `#047857` / `#34D399`, soft emerald tint
- `cancelled`: Stone `#57534E` / `#A8A29E`, soft stone tint

## Typography
- Single disciplined UI family: `Vazirmatn` (`--font-vazirmatn`), `font-feature-settings: "tnum"` on numeric metrics, dates, and table counters.
- Tight Operate scale (`12px` metadata, `13px–14px` body & table cells, `16px–18px` section headers, `22px–26px` page titles & KPI totals).

## Motion Language (`motion/react`)
- Wrapped in `<MotionConfig reducedMotion="user">`.
- Crisp springs (`type: "spring", stiffness: 420, damping: 34`) and `150–240ms` exponential ease-out `[0.22, 1, 0.36, 1]`.
- `layoutId` shared element glides on tabs and view switchers (`جدول / کانبان / تقویم`).
- Left-edge RTL slide-over drawers for Task Detail and Analytics Drill-Down.
- Optimistic state updates for instant task completion, inline assignee changes, subtask toggling, and Kanban drag-and-drop.

## Craft Floor Rules Enforced
- Icons strictly via `lucide-react` (`strokeWidth={1.75}`); zero emoji/unicode UI icons.
- Zero eyebrow/kicker labels above headings.
- Zero one-sided accent bars (`border-r-4`) on rounded containers; use full borders, semantic pills, or leading icon badges.
- Zero nested cards inside cards; use hairline dividers and whitespace rhythm.
