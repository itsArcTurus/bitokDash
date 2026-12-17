# Bitok AI Layer Optimization — Design Specification

**Date:** 2026-12-18  
**Repository:** `Anjomn-task-manager` (`bitok-task-manager`)  
**Scope:** System-level optimization of the API-connected AI layer (`/api/ai/decompose`, `/api/ai/command`, `src/lib/ai*`) aligned with *Bitok Association Management System Design Specification v1.0*.

---

## 1. Intent & Why

The current AI integration in Bitok uses two separate raw `fetch()` implementations (`src/lib/ai-decomposer.ts` and `src/app/api/ai/command/route.ts`) with brief prompts, incomplete database grounding, and no post-generation domain validation. As a result:
- It cannot suggest real assignees (`existingMembers` is unused in `/api/ai/decompose`).
- It lacks Bitok-specific organizational rules (Circle 3-level limit, unique Owner per circle, `BitEvent` vs `Association Event`, `BitMedia` Full Outsourcing vs Mentorship, and Simplicity First).
- It fetches up to 25 arbitrary tasks across the whole association rather than scoped event/bit tasks, wasting tokens while risking semantic duplicates.
- `/api/ai/command` uses an outdated default model (`gemini-2.0-flash`), lacks thinking-part filtering and Zod schema validation, and provides no bit descriptions to the router.

The goal is to turn the AI layer into a **spec-faithful, grounded, token-efficient, self-correcting subsystem** using API-connected models (Gemini / OpenAI-compatible) without altering the UI design or core business logic.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
1. **Organizational & Role Fidelity:** Model Bitok's Circle hierarchy (`Association` -> `Static Bits` / `Association Events` -> `Bit Events` -> `Tasks` -> `Subtasks`, max 3 nested levels, unique `Owner`), cumulative roles (`Secretary`, `Coordinator / Head of Bit`, `Mentor`, `Member`), and `BitMedia` collaboration rules (**Model A: Full Outsourcing** vs **Model B: Collaboration & Mentorship**).
2. **Complexity-Proportional Decomposition:** Avoid over-engineering simple activities; generate 1–3 tasks when a goal is small/single-owner and 4–8 tasks only when multi-step or cross-bit coordination is genuinely needed.
3. **Accurate Classification & Grounded Assignment:** Classify target `bitId` (using live DB bits, never hardcoded assumptions) and optional `suggestedAssigneeId` (using live bit members, roles, and lightweight workload load buckets) with zero invented names.
4. **Anti-Duplication & Grounded Memory:** Use scoped active DB tasks (same event/tag and target bit) plus normalized Persian similarity checks to avoid duplicate or synonymous tasks.
5. **Deterministic Validation + Conditional Self-Repair:** Enforce structural, DAG, deadline, entity-grounding, and `BitMedia` constraints in TypeScript, triggering a targeted repair call *only* when a hard violation occurs.
6. **Token & Memory Efficiency:** Order static rules first for Prompt Caching, compact DB context snapshots, separate fast router tiering from heavier decomposer tiering, and track token `usage`.
7. **Measurable Quality:** Provide a Vitest Golden Eval & Validator test suite, plus modular policy files (`src/lib/ai/policy.ts`, `src/lib/ai/prompts.ts`) so future spec PDF updates require editing only that isolated layer.

### Non-Goals
- Modifying the UI layout, visual components, or core non-AI business rules (`src/lib/permissions.ts`, `src/lib/task-rules.ts`, DB schema).
- Training/fine-tuning custom model weights or generating SFT `JSONL` datasets.
- Generating standalone tasks outside events via AI (per product owner clarification: standalone single tasks can exist in the app when created manually by users, and AI does not need to generate or block them).

### Anti-Goals
- **Always-on 2-call LLM loops** (Planner + Critic LLM on every request), which double latency and exhaust free-tier API quotas.
- **Unfiltered DB dumps** (all historical/archived tasks or cross-association data) in prompts.
- **Hardcoded bit lists** that ignore dynamic bits stored in the `bits` table.

---

## 3. Constraints

1. **Dynamic Runtime Providers:** Credentials and model choices come dynamically per association from `aiSettings` (`provider`: `"gemini" | "openai"`, `apiKey`, `baseUrl`, `model`) with fallback to environment variables (`GEMINI_API_KEY`, `AI_API_KEY`, `AI_BASE_URL`, `AI_PROVIDER`, `AI_MODEL`).
2. **Free-Tier Resilience & Offline Fallback:** Must work cleanly within free-tier timeouts (`30s`), handle Gemini thinking parts, and preserve the deterministic Persian offline fallback (`source: "fallback"`) whenever keys are missing or upstream calls fail.
3. **Multi-Tenant Isolation & RBAC Privacy (Confirmed):**
   - All DB queries must stay strictly scoped to `ctx.association.id`.
   - **Member & Workload Scope:** For `Secretary`, `context-builder.ts` may include members across all association bits. For a non-Secretary `Coordinator`, `context-builder.ts` **must** scope member lists and `loadLevel` strictly to `ctx.permissions.coordinatedBitIds`. Cross-bit outsourced tasks (e.g., `BitMedia` Model A requested by another bit's Coordinator) **must** keep `suggestedAssigneeId: null` so `BitMedia`'s own Coordinator assigns them.
   - **Event Anti-Duplication Scope:** When `tagId` is provided for a shared event, `context-builder.ts` may include **raw task titles only** (no assignee, no workload, no status) from that `tagId` inside the server-side prompt to prevent cross-bit duplicate work, without exposing them in API responses.
4. **Backward Compatibility:** Keep `decomposeGoalToTasks` export signature backward-compatible and extend `/api/ai/decompose` and `/api/ai/command` responses additively so existing callers and tests do not break.

---

## 4. Approaches Considered & Selected

1. **Approach 1 (Selected): Unified Vercel AI SDK (`ai`) + Grounded Context Engine + Deterministic Critic & Conditional Repair + Golden Evals**
   - Unifies Gemini and OpenAI-compatible execution via `generateText` + `Output.object({ schema })`, adds dynamic provider factories bound to `aiSettings`, compact DB context building, deterministic validation with conditional 1-shot self-repair, and Vitest evals.
2. **Approach 2: Hardened Native `fetch()` (No new dependencies)**
   - Same context/validator design, but manually maintains raw HTTP payloads, `responseJsonSchema`, thinking-part extraction, and usage parsing across providers. Rejected in favor of Approach 1's standard SDK abstractions and maintainability.
3. **Approach 3: Always-On Planner + Critic Dual-LLM Pipeline**
   - Always runs a second LLM critique call per request. Rejected due to 2× latency and token cost on free-tier APIs.

---

## 5. Architecture & Detailed Design

### 5.1. Module Structure

Keep `src/lib/ai-decomposer.ts` as a backward-compatible facade while organizing the core under `src/lib/ai/`:

| File | Responsibility |
|---|---|
| `src/lib/ai/provider.ts` | Dynamic AI SDK provider factory (`@ai-sdk/google`, `@ai-sdk/openai-compatible` / `@ai-sdk/openai`), model tiering (`router` vs `decomposer` vs `repair` when `model` is unset; **when `aiSettings.model` or `AI_MODEL` is explicitly set, all tiers use that exact model** to avoid 404s on custom `baseUrl` endpoints), `Output.object` execution, timeout (`30s`), normalized error & token `usage` reporting. Defaults when unset: Gemini (`router`/`repair`: `gemini-2.5-flash-lite`, `decomposer`: `gemini-2.5-flash`); OpenAI-compatible (`llama-3.3-70b-versatile` for Groq/default, `gpt-4o-mini` for `api.openai.com`). |
| `src/lib/ai/policy.ts` | Canonical Bitok ruleset extracted from Spec v1.0 (Circle hierarchy, unique Owner, role matrix, `BitMedia` Model A vs B, complexity sizing, standalone-task tolerance). Isolated so future spec updates only touch this file + prompts + evals. |
| `src/lib/ai/prompts.ts` | Cache-friendly static system prompt prefix (policy + concise Persian few-shot exemplars) + dynamic context injectors for **Command Router** and **Goal Decomposer** + targeted repair prompt template. |
| `src/lib/ai/context-builder.ts` | Server-side DB collector & compactor. Queries bits, bit members + roles + term workload bucket, and scoped active tasks within a strict token/character budget. |
| `src/lib/ai/validator.ts` | Deterministic Domain Critic: entity grounding (bits & members), Persian text normalization & deduplication, DAG + deadline topological validation, `BitMedia` Model A/B sanity check, and repair-trigger decision. |
| `src/lib/ai/command-router.ts` | Upgraded intent classifier (`create_meeting`, `create_project`, `create_task`, `navigate`) with schema validation, bit/member/tag grounding, and improved Persian heuristic fallback. |
| `src/lib/ai/decomposer.ts` | Orchestrates `context-builder` -> `prompts` -> `provider` -> `validator` -> optional single-pass `repair` -> deterministic fallback. |

### 5.2. Context Builder & Memory Grounding (`context-builder.ts`)

1. **Scoped Existing Tasks (Anti-Duplication Memory):**
   - Query active non-deleted tasks (`isNull(tasks.deletedAt)`) in `ctx.association.id` and active term (`ctx.activeTerm?.id`, if present), excluding `cancelled` tasks.
   - Priority order up to a strict budget (max **25 titles / ~1,200 chars**):
     1. Tasks linked to the selected `tagId` (same event/project).
     2. Active tasks in the primary `bitId`.
   - Format compactly as `[BitName] Task Title (status)` so the LLM knows what already exists without wasting tokens.
2. **Bits & Live Members Snapshot:**
   - Include all non-archived bits in the association: `{ id, name, description }` (truncate long descriptions to ~120 chars).
   - For `/api/ai/decompose`, load members who belong to the association's bits (prioritizing the target `bitId` and `BitMedia`), including:
     - `userId`, `fullName`
     - `bitRoles` (e.g., `BitRoad:coordinator`, `BitMedia:member`, `BitChallenge:mentor`)
     - `loadLevel`: `"light" | "moderate" | "heavy"` derived from count of active (`in_progress` / `blocked` / `pause_requested`) tasks in the active term (`0–2` = `light`, `3–4` = `moderate`, `5+` = `heavy`, aligned with `OVERLOAD_THRESHOLDS.activeTasks = 5`).
   - Cap member list cleanly (e.g. up to 30 active members, prioritizing coordinators, mentors, and members of the target bit and `BitMedia`).
3. **Temporal & Event Context:**
   - Pass today's ISO + Jalali date (using `src/lib/jalali.ts`), `targetDeadline` + `daysUntilDeadline`, `eventTagName`, and `eventScope` (`"bit_event"` if `tag.bitId` is set, `"association_event"` if `tag.bitId === null`, or `"unspecified"`).

### 5.3. Prompt Engineering & Token Optimization (`prompts.ts`)

1. **Cacheable Static Prefix First:** Place invariant Bitok organizational rules, role semantics, `BitMedia` Model A vs B rules, output rules, and 3 ultra-compact Persian few-shot exemplars at the top of `systemPrompt`, and dynamic DB context (`bits`, `members`, `existingTasks`, `goal`) at the bottom (`userPrompt` / dynamic tail).
2. **Circle Hierarchy & Role Rules (Spec §4–5, Inline Summary):**
   - Maximum 3 nested Circle levels (`Association` -> `Static Bits` / `Association Events` -> `Bit Events` -> `Tasks` -> `Subtasks`). AI decomposes inside an Event into at most **2 execution levels** (`Task` -> `Subtask`) and never invents nested sub-circles.
   - Each Circle/Task has a single accountable Owner. For routine execution tasks, prefer bit `member`s (`light`/`moderate` load) first; suggest `coordinator` only when the bit has no other members or for small 1-person coordinator-owned activities; `mentor` supervises/reviews rather than taking routine execution unless no other member exists.
3. **Complexity Sizing Rule (Spec §1.2 & §4.3):**
   - Explicitly instruct the model *not* to pad simple goals into 4–7 tasks. Simple single-person goals yield **1–3** tasks; medium events yield **3–5** tasks; cross-bit events yield **5–8** tasks (hard max 10).
4. **BitMedia Collaboration Rules (Spec §9):**
   - **Model A (Full Outsourcing):** When an event in Bit X requires a concrete media deliverable (poster, teaser, cover, social campaign) and a `BitMedia` bit exists in DB, assign that task's `suggestedBitName` to `BitMedia` (`collaborationMode: "outsourcing"`).
   - **Model B (Collaboration & Mentorship):** When Bit X retains execution ownership and only needs consultation/review from `BitMedia` (e.g., writing onboarding letter, reviewing draft), keep `suggestedBitName` on Bit X and note mentorship/consultation in task description/subtasks (`collaborationMode: "mentorship"`).
   - If the association has **no `BitMedia` bit** in DB, skip Model A/B outsourcing and keep tasks `"internal"` within existing DB bits.
5. **Zero-Hallucination & Grounded Assignment:**
   - Instruct the model to pick `suggestedBitName` *strictly* from the provided Bits list, and `suggestedAssigneeName` *strictly* from the provided Members list (preferring `light`/`moderate` load members of the chosen bit, or `null` if no member fits or no members are provided).

### 5.4. Output Schemas & API Contracts

#### Decomposer Output (`ProposedTask`)
Extend `ProposedTask` additively:
```ts
export interface ProposedTask {
  tempId: string;
  title: string;
  description: string;
  suggestedBitName?: string | null;
  suggestedBitId?: string | null;
  suggestedAssigneeName?: string | null;
  suggestedAssigneeId?: string | null;
  collaborationMode?: "internal" | "outsourcing" | "mentorship";
  priority: TaskPriority;
  relativeDaysFromNow: number;
  dependsOnTempId: string | null;
  subtasks: string[];
}
```
And `DecomposeResult` additively includes:
```ts
usage?: { inputTokens?: number; outputTokens?: number; totalTokens?: number };
repaired?: boolean;
warnings?: string[];
```

#### Command Router Output (`AiCommandResponse`)
Use Zod schema validation for LLM responses in `/api/ai/command` with `intent` in `["create_meeting", "create_project", "create_task", "navigate"]`, grounding `bitId`, `assigneeId`, and optional `tagId` against live association records, plus bit descriptions in the prompt so commands like *"طراحی پوستر معارفه"* route to `BitMedia` accurately.

### 5.5. Deterministic Validator & Conditional Self-Repair (`validator.ts`)

After the primary LLM call returns structured output:
1. **Entity Grounding:** Resolve `suggestedBitName` -> exact/normalized match in `allBits` (else fallback to primary `bitId` + warning). Resolve `suggestedAssigneeName` -> exact/normalized match in `members` (else `null` + warning — never keep an unverified name).
2. **Persian Normalization & Deduplication:** Normalize Arabic/Persian characters (`ي->ی`, `ك->ک`, ZWNJ/punctuation), remove Persian stopwords, and check overlap against `existingTaskTitles` and earlier tasks in the same proposal.
   - High similarity (`>= 0.75`) against an existing task -> drop or mark as critical violation.
   - High similarity between two proposed tasks -> merge/drop duplicate.
3. **Topological DAG & Deadline Validation:**
   - Ensure `dependsOnTempId` points strictly to an earlier valid task (no self/forward/cycle references).
   - Ensure `prerequisite.relativeDaysFromNow <= dependent.relativeDaysFromNow` (clamp/fix minor inversions deterministically; flag major inversions).
   - If `targetDeadline` is provided, cap all `relativeDaysFromNow` within `[1, maxDays]`.
4. **Conditional Single-Pass Repair & `BitMedia` Handling:**
   - If `BitMedia` exists in DB and a task has a soft `BitMedia` Model A/B phrasing mismatch, emit a deterministic `warning` (do **not** burn an extra LLM repair call solely for phrasing).
   - Trigger **at most 1** lightweight repair call *only if* critical violations exist (e.g., all/majority of tasks duplicated existing tasks, or >1 unresolvable bit/dependency violation, or 0 valid tasks left after filtering).
   - Pass only the compact violation list + original JSON to repair, keeping token cost minimal.
   - If repair fails or times out, apply deterministic cleanup or fall back safely to `buildFallbackBreakdown`.

### 5.6. Minimal UI Wiring

In `src/components/tasks/ai-decompose-modal.tsx`:
- When mapping `data.tasks` into `proposals` (lines 97–118), initialize `assigneeId: t.suggestedAssigneeId ?? ""` (keeping all UI elements, dropdowns, and visual layout unchanged).
- In `src/app/api/ai/decompose/route.ts`: pass live association bits, bit members + roles + term workload counts, and scoped existing tasks to `decomposeGoalToTasks`.

### 5.7. Testing & Golden Eval Suite (`tests/`)

1. **`tests/ai-decomposer.test.ts`:** Update/retain unit tests mocking AI SDK / provider transport so existing behavior (fallback when no key, error reporting, `configOverride` priority, cyclic dependency stripping) remains 100% verified.
2. **`tests/ai-validator.test.ts`:** Deterministic tests for Persian normalization, duplicate detection against `existingTaskTitles`, hallucinated bit/member stripping, `BitMedia` Model A vs B checks, deadline clamping, and conditional repair triggering only on hard violations.
3. **`tests/ai-command.test.ts`:** Tests for `/api/ai/command` intent routing, heuristic fallback, and grounded entity matching.
4. **`tests/ai-evals.test.ts`:** Golden scenario suite (Bit Event, Association Event, simple 1–2 task activity, `BitMedia` Model A outsourcing vs Model B mentorship, duplicate-heavy event, tight deadline) runnable deterministically on mock/validator layers and optionally against a live API when `AI_EVAL_LIVE=1` + API key are set.

---

## 6. What Is Left to the Builder

- Verify exact installed versions and API signatures of `ai`, `@ai-sdk/google`, and `@ai-sdk/openai-compatible` (or `@ai-sdk/openai`) from `node_modules/ai/docs/` at implementation time before writing provider/SDK calls.
- Calibrate the exact Persian bigram/token overlap threshold (around `0.72–0.78`) using the Golden Eval test cases so true duplicates are caught without dropping legitimately distinct sub-phases.
- Keep `src/lib/ai/provider.ts` compatible with custom OpenAI-compatible `baseUrl` providers (such as Groq or local/proxy endpoints) that may only support `json_object` rather than strict `json_schema` mode if `Output.object` encounters a provider-specific capability difference.
