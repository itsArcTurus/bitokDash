# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Next.js App Router (TypeScript) + Tailwind CSS + Drizzle ORM + Turso (libSQL/SQLite) + Framer Motion (`motion`) + `@dnd-kit` + Recharts + Vercel Hobby Free Tier

## Users

Student association secretaries (`دبیر انجمن`), specialized team coordinators (`کوردینیتور بیت`), executing bit members (`عضو بیت`), technical mentors (`منتور`), and general association members (`عضو انجمن`) working across desktop and mobile in Persian (`fa-IR` / RTL) without VPN access.

## Product Purpose

Eliminate scattered coordination across chat groups by organizing multi-association, bit-centric tasks with 5 clear statuses, mandatory structured reasons for blockers/pauses/cancellations, event tagging, AI Goal-to-Tasks decomposition, and a Frontstage/Backstage Drill-Down analytics dashboard that keeps core priorities visible while revealing deep details on demand.

## Positioning

A zero-bureaucracy, RTL-native student association task & bottleneck intelligence system featuring cumulative per-bit roles, strict manager-only workload privacy (preventing unfair public judgment), structured task-to-task dependency blocking, and free server-side AI task breakdown.

## Operating Context

Multi-association isolation, specialized Bits (`BitChallenge`, `BitRoad`, `ZeroBit`, `BitMedia`, `عمومی انجمن`), concurrent multi-bit membership with distinct roles per bit, academic Terms/Cohorts preserving historical records across leadership rotations, Jalali (Shamsi) calendar dates, and council/university meeting reporting.

## Capabilities and Constraints

- Scale ceiling: < 50 users and < 1,000 tasks per association.
- Hosting & cost: Vercel Free (Hobby) + Turso Free Tier (`local.db` locally) + Free server-side AI API (Gemini Flash / OpenAI-compatible + deterministic Persian fallback).
- Cumulative RBAC with strict server-side workload analytics isolation (non-managers get HTTP 403; Bit Coordinators only see their managed bit's members with cross-bit counts anonymized).
- 5 task statuses (`in_progress`, `pause_requested`, `blocked`, `completed`, `cancelled`) with mandatory dependency or reason metadata on non-active transitions.
- Views: Frontstage/Backstage Drill-Down Dashboard (7 charts), Quick Task Bar, Table with inline assignee editing, Drag-and-Drop Kanban, Jalali Calendar, Trash/Restore, Notifications, Audit Log & Print-to-PDF Council Report.

## Product Principles

1. **Frontstage Calm, Backstage Depth:** Primary concerns and immediate actions stay front-and-center; secondary analytics, checklists, and dependency chains slide in smoothly via drill-down drawers and backstage tabs.
2. **Zero Bureaucracy, Full Transparency:** Keep 5 straightforward statuses while enforcing clarity on why work stops, pauses, or gets cancelled.
3. **Supportive, Non-Judgmental Metrics:** Member workload and overload indicators exist strictly for managers to rebalance load and support members—never for public ranking.
4. **Fluid, Tactile Responsiveness:** Crisp 150–240ms physical spring motion and optimistic updates so every action feels effortless.

## Accessibility & Inclusion

Full RTL (`dir="rtl"`, `lang="fa"`), high-contrast daylight and obsidian dark palettes, `Vazirmatn` typography with tabular numerals, keyboard shortcuts (`Ctrl+K`, `Enter` quick-add, `Esc` drawer close), and full `prefers-reduced-motion` support.
