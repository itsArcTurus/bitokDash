# Bitok AI Layer Optimization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Optimize Bitok's API-connected AI system (`/api/ai/decompose` and `/api/ai/command`) using Vercel AI SDK (`ai`), grounded DB context compaction, spec-faithful Bitok prompting, deterministic domain validation with conditional single-pass self-repair, and a Vitest Golden Eval suite.

**Architecture:** Extract AI execution, Bitok organizational policy, cache-friendly prompts, RBAC-safe DB context building, and deterministic validation/repair into modular files under `src/lib/ai/`, while keeping `src/lib/ai-decomposer.ts` as a backward-compatible facade. Wire `/api/ai/decompose`, `/api/ai/command`, and 1-line `suggestedAssigneeId` pre-fill in `ai-decompose-modal.tsx` without altering UI layout or DB schema.

**Tech Stack:** Next.js 15 App Router, TypeScript 5.8, Zod 3.25, Drizzle ORM (`@libsql/client`), `jalaali-js`, Vercel AI SDK (`ai`, `@ai-sdk/google`, `@ai-sdk/openai-compatible`), Vitest 3.

**Spec:** `docs/superpowers/specs/2026-12-18-ai-optimization-design.md`

## Global Constraints

- Do NOT modify DB schema (`src/db/schema.ts`), UI layout/components (except additive `assigneeId: t.suggestedAssigneeId ?? ""` pre-fill in `src/components/tasks/ai-decompose-modal.tsx`), or core RBAC/task rules (`src/lib/permissions.ts`, `src/lib/task-rules.ts`).
- Preserve dynamic runtime provider configuration (`configOverride` -> `aiSettings` DB -> `process.env`) and deterministic Persian offline fallback (`source: "fallback"`) with 30s request timeout.
- When `aiSettings.model` or `AI_MODEL` is explicitly set, all tiers (`router`, `decomposer`, `repair`) MUST use that exact model; tier defaults apply only when no explicit model is set (`gemini-2.5-flash-lite` for `router`/`repair`, `gemini-2.5-flash` for `decomposer`, `llama-3.3-70b-versatile` or `gpt-4o-mini` for OpenAI-compatible).
- Enforce RBAC privacy: `Secretary` sees all association bits' members & `loadLevel`; non-Secretary `Coordinator` sees members & `loadLevel` strictly for `ctx.permissions.coordinatedBitIds`, and cross-bit outsourced tasks MUST resolve `suggestedAssigneeId: null`. Shared `tagId` anti-duplication queries expose raw task titles only inside server-side prompts.
- Always read `node_modules/ai/docs/` after installing `ai` to verify exact installed v6+ APIs before writing SDK calls (never write AI SDK code from memory).

## Review Focus

- Custom OpenAI-compatible `baseUrl` (e.g., Groq, OpenRouter, local proxy) rejecting strict `json_schema` mode or failing if an explicit model is overridden -> tested in `tests/ai-provider.test.ts` (Task 1).
- Non-Secretary Coordinator decomposing a shared `tagId` event or outsourcing to `BitMedia` -> must not leak `BitMedia` member names/`loadLevel` or suggest cross-bit assignees, while still receiving anonymized raw `tagId` task titles for deduplication -> tested in `tests/ai-context-builder.test.ts` & `tests/ai-validator.test.ts` (Tasks 2 & 3).
- Persian normalization edge cases (Arabic `ي`/`ك`, ZWNJ/نیم‌فاصله, punctuation, Persian digits) bypassing duplicate detection -> tested in `tests/ai-validator.test.ts` (Task 3).
- Newly created associations lacking a `BitMedia` bit -> Model A/B outsourcing must be skipped cleanly and tasks remain `"internal"` -> tested in `tests/ai-validator.test.ts` & `tests/ai-evals.test.ts` (Tasks 3 & 6).
- Upstream HTTP errors, 30s timeouts, malformed JSON, or failed single-pass repair -> must never throw unhandled errors and must degrade cleanly to Persian deterministic fallback with `errorDetail` -> tested in `tests/ai-decomposer.test.ts` & `tests/ai-command.test.ts` (Tasks 4 & 5).

---

### Task 1: AI SDK Dependencies & Unified Provider Layer

**Files:**
- Modify: `package.json`
- Create: `src/lib/ai/provider.ts`
- Test: `tests/ai-provider.test.ts`

**Interfaces:**
- Produces:
  - `AiTier = "router" | "decomposer" | "repair"`
  - `AiRuntimeConfig = { provider: "gemini" | "openai"; apiKey: string; baseUrl?: string; model: string; explicitModel: boolean }`
  - `AiUsage = { inputTokens?: number; outputTokens?: number; totalTokens?: number }`
  - `resolveAiRuntimeConfig(tier: AiTier, override?: AiConfigOverride): AiRuntimeConfig | { errorDetail: string }`
  - `runStructuredObject<T>(opts: { tier: AiTier; schema: z.ZodType<T>; system: string; prompt: string; temperature?: number; timeoutMs?: number; override?: AiConfigOverride }): Promise<{ ok: true; source: "gemini" | "openai_compatible"; model: string; data: T; usage?: AiUsage } | { ok: false; errorDetail: string }>`

- [ ] **Step 1: Install `ai`, `@ai-sdk/google`, and `@ai-sdk/openai-compatible`**

Run: `npm install ai @ai-sdk/google @ai-sdk/openai-compatible` (outside sandbox if network requires it; rerun up to 2x if Windows EPERM occurs).
Then inspect `node_modules/ai/package.json` and `node_modules/ai/docs/` (specifically `generateText`, `Output.object`, `createGoogleGenerativeAI`, `createOpenAICompatible`) to verify exact installed APIs and option names.

- [ ] **Step 2: Write the failing tests in `tests/ai-provider.test.ts`**

Write tests asserting:
1. `resolveAiRuntimeConfig("router", { provider: "gemini", apiKey: " k ", model: "gemini-2.5-pro" })` keeps explicit `"gemini-2.5-pro"` across all tiers (`router`, `decomposer`, `repair`) and trims quotes/whitespace on `apiKey`.
2. `resolveAiRuntimeConfig("router", { provider: "gemini", apiKey: "k" })` defaults to `"gemini-2.5-flash-lite"`, while `"decomposer"` defaults to `"gemini-2.5-flash"`.
3. `resolveAiRuntimeConfig("decomposer", { provider: "openai", apiKey: "k", baseUrl: "https://api.openai.com/v1" })` defaults to `"gpt-4o-mini"`, whereas custom/Groq `baseUrl` defaults to `"llama-3.3-70b-versatile"`.
4. `runStructuredObject` falls back to plain JSON-text generation + Zod parsing if strict structured output (`Output.object`) throws a schema-unsupported provider error on a custom OpenAI-compatible `baseUrl`, and returns `{ ok: false, errorDetail }` cleanly on HTTP 400 or timeout without throwing.

- [ ] **Step 3: Run tests to verify they fail**

Run: `npx vitest run tests/ai-provider.test.ts`
Expected: FAIL because `src/lib/ai/provider.ts` does not exist yet.

- [ ] **Step 4: Implement `src/lib/ai/provider.ts`**

Implement `resolveAiRuntimeConfig` and `runStructuredObject` using the verified `node_modules/ai/docs/` APIs (`generateText`, `Output.object({ schema })`, `createGoogleGenerativeAI`, `createOpenAICompatible`), 30s `AbortSignal.timeout(timeoutMs ?? 30000)`, and safe error normalization (`readAiErrorDetail`). Support `ai` `mock` / custom `LanguageModel` injection in tests if needed via an optional `_modelOverride` parameter or `vi.mock`.

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run tests/ai-provider.test.ts`
Expected: PASS (all 4 tests green).

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json src/lib/ai/provider.ts tests/ai-provider.test.ts
git commit -m "feat(ai): add unified AI SDK provider layer with tiering and safe fallback"
```

---

### Task 2: Bitok Policy, Cache-Friendly Prompts & Grounded Context Builder

**Files:**
- Create: `src/lib/ai/policy.ts`
- Create: `src/lib/ai/prompts.ts`
- Create: `src/lib/ai/context-builder.ts`
- Test: `tests/ai-context-builder.test.ts`

**Interfaces:**
- Consumes: `src/db/schema.ts`, `src/lib/permissions.ts` (`EffectivePermissions`), `src/lib/constants.ts` (`OVERLOAD_THRESHOLDS`), `src/lib/jalali.ts` (`formatJalali`)
- Produces:
  - `LoadLevel = "light" | "moderate" | "heavy"`
  - `GroundedBit = { id: string; name: string; description: string }`
  - `GroundedMember = { id: string; fullName: string; bitRoles: Array<{ bitId: string; bitName: string; role: "coordinator" | "mentor" | "member" }>; loadLevel: LoadLevel }`
  - `GroundedContext = { associationName: string; associationDescription: string; primaryBit: GroundedBit; allBits: GroundedBit[]; hasBitMedia: boolean; eventTagName?: string; eventScope: "bit_event" | "association_event" | "unspecified"; todayIso: string; todayJalali: string; maxDeadlineDays: number; members: GroundedMember[]; existingTaskTitles: string[]; scopedTaskSummaryLines: string[] }`
  - `compactContextData(input: CompactContextInput): GroundedContext` (pure function, testable without DB)
  - `buildDecomposeContextFromDb(opts: { associationId: string; associationName: string; associationDescription: string; termId: string | null; permissions: EffectivePermissions; bit: GroundedBit; tagId?: string | null; targetDeadline?: string | null }): Promise<GroundedContext>`
  - `buildDecomposePrompts(ctx: GroundedContext, goal: string): { system: string; prompt: string }`
  - `buildCommandPrompts(opts: { bits: GroundedBit[]; members: Array<{ id: string; fullName: string }>; tags: Array<{ id: string; name: string }>; query: string }): { system: string; prompt: string }`

- [ ] **Step 1: Write the failing tests in `tests/ai-context-builder.test.ts`**

Write tests asserting:
1. **RBAC privacy for Coordinator vs Secretary:** In `compactContextData`, when `permissions.isSecretary === false` and `coordinatedBitIds = ["bit-zerobit"]`, members belonging *only* to `"bit-media"` are excluded from `members` (and their `loadLevel` is never exposed), while `Secretary` receives all bit members with `loadLevel` (`0-2` -> `"light"`, `3-4` -> `"moderate"`, `>=5` -> `"heavy"`).
2. **Token-budgeted task compaction:** Given 40 tasks across a shared `tagId`, target `bitId`, and unrelated bits, `scopedTaskSummaryLines` prioritizes `tagId` tasks first, then target `bitId` tasks, excludes `cancelled`/`deleted` tasks, omits assignee names from `tagId` lines, and stays within `<= 25` items and `<= 1200` chars.
3. **Cacheable prompt layout & Bitok policy:** `buildDecomposePrompts` places the static Bitok policy + 3 few-shot exemplars in `system` (identical across goals for the same ruleset) and dynamic `bits`/`members`/`scopedTaskSummaryLines`/`goal` in `prompt`, and sets `hasBitMedia = false` when no `BitMedia` bit exists in `allBits`.
4. **Target deadline calculation:** `maxDeadlineDays` clamps accurately between `1` and `180` based on `targetDeadline` vs `now`, defaulting to `60` when omitted.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/ai-context-builder.test.ts`
Expected: FAIL because `policy.ts`, `prompts.ts`, and `context-builder.ts` do not exist.

- [ ] **Step 3: Implement `src/lib/ai/policy.ts`, `src/lib/ai/prompts.ts`, and `src/lib/ai/context-builder.ts`**

- `policy.ts`: Encode canonical Bitok v1.0 rules (Circle 3-level hierarchy -> AI outputs max 2 execution levels `Task -> Subtask`; unique Owner; role preference: `member` > `coordinator` > `mentor`; Simplicity First 1–3 tasks for small goals; `BitMedia` Model A vs Model B; manual standalone tasks tolerated outside AI).
- `prompts.ts`: Build static cacheable `system` prompt prefix + 3 concise Persian exemplars (simple 2-task activity, `BitEvent` with `BitMedia` Model A vs B, `Association Event`) + dynamic `prompt` formatter, plus `buildCommandPrompts` and `buildRepairPrompt`.
- `context-builder.ts`: Implement pure `compactContextData` + Drizzle DB loader `buildDecomposeContextFromDb`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/ai-context-builder.test.ts`
Expected: PASS (all 4 tests green).

- [ ] **Step 5: Commit**

```bash
git add src/lib/ai/policy.ts src/lib/ai/prompts.ts src/lib/ai/context-builder.ts tests/ai-context-builder.test.ts
git commit -m "feat(ai): add Bitok policy, cache-friendly prompts, and RBAC-safe context builder"
```

---

### Task 3: Deterministic Domain Validator & Conditional Self-Repair

**Files:**
- Create: `src/lib/ai/validator.ts`
- Test: `tests/ai-validator.test.ts`

**Interfaces:**
- Consumes: `GroundedContext` from `src/lib/ai/context-builder.ts`, `ProposedTask` from `src/lib/ai/types.ts` (or shared types file)
- Produces:
  - `ValidationReport = { tasks: ProposedTask[]; warnings: string[]; criticalViolations: string[]; needsRepair: boolean }`
  - `normalizePersianText(input: string): string`
  - `computePersianSimilarity(a: string, b: string): number`
  - `validateAndGroundTasks(rawTasks: ProposedTask[], ctx: GroundedContext, opts?: { isSecretary?: boolean; coordinatedBitIds?: string[] }): ValidationReport`

- [ ] **Step 1: Write the failing tests in `tests/ai-validator.test.ts`**

Write tests asserting:
1. **Persian normalization & duplicate detection:** `normalizePersianText` normalizes Arabic `ي`/`ك`, ZWNJ (`\u200c`), Persian/Arabic digits, and punctuation so `"طراحی پوستر معارفه"` and `"طراحي پوستر معارفه\u200c"` score `>= 0.75` similarity and are flagged/deduplicated against `existingTaskTitles` and intra-plan duplicates.
2. **Zero-hallucination entity grounding & Coordinator cross-bit guard:** Unknown `suggestedBitName` falls back to `ctx.primaryBit` with a warning; unknown `suggestedAssigneeName` becomes `suggestedAssigneeId: null, suggestedAssigneeName: null` with a warning; when a non-Secretary `Coordinator` of `ZeroBit` gets a task routed to `BitMedia`, `suggestedAssigneeId` is forced to `null`.
3. **DAG & deadline topological clamping:** Forward/cyclic `dependsOnTempId` is stripped; if prerequisite `t1` has `relativeDaysFromNow: 8` and dependent `t2` has `relativeDaysFromNow: 4`, `t2` is adjusted `>= t1`, and all values are clamped to `<= ctx.maxDeadlineDays`.
4. **Missing `BitMedia` bit & conditional repair trigger:** When `ctx.hasBitMedia === false`, `collaborationMode: "outsourcing"` is normalized to `"internal"` without triggering `needsRepair`. `needsRepair` becomes `true` *only* on hard violations (e.g., `0` valid tasks remaining after duplicate removal, or `>= 2` duplicate tasks / critical inversions), and stays `false` for soft `BitMedia` Model A/B phrasing warnings.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/ai-validator.test.ts`
Expected: FAIL because `src/lib/ai/validator.ts` does not exist.

- [ ] **Step 3: Implement `src/lib/ai/validator.ts`**

Implement Persian normalization, stopword-filtered token + bigram Dice similarity, bit/assignee grounding, cross-bit Coordinator privacy guard, topological dependency & deadline repair, `BitMedia` Model A/B soft warning check, and `needsRepair` decision.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/ai-validator.test.ts`
Expected: PASS (all 4 tests green).

- [ ] **Step 5: Commit**

```bash
git add src/lib/ai/validator.ts tests/ai-validator.test.ts
git commit -m "feat(ai): add deterministic Bitok validator, Persian deduplicator, and repair trigger"
```

---

### Task 4: Unified Goal Decomposer, `/api/ai/decompose`, and Modal Assignee Pre-Fill

**Files:**
- Create: `src/lib/ai/decomposer.ts`
- Modify: `src/lib/ai-decomposer.ts` (facade re-exporting from `src/lib/ai/decomposer.ts`)
- Modify: `src/app/api/ai/decompose/route.ts`
- Modify: `src/components/tasks/ai-decompose-modal.tsx:96-119`
- Test: `tests/ai-decomposer.test.ts`

**Interfaces:**
- Consumes: `provider.ts`, `context-builder.ts`, `prompts.ts`, `validator.ts`
- Produces:
  - `decomposeGoalToTasks(input: DecomposeGoalInput): Promise<DecomposeResult>` (preserving all existing input fields + accepting optional `groundedContext`, `isSecretary`, `coordinatedBitIds`)
  - Additive `ProposedTask` fields: `suggestedBitId`, `suggestedAssigneeName`, `suggestedAssigneeId`, `collaborationMode`
  - Additive `DecomposeResult` fields: `usage`, `repaired`, `warnings`

- [ ] **Step 1: Update/write tests in `tests/ai-decomposer.test.ts`**

Keep all existing behavioral assertions (Persian fallback when no key, graceful fallback on invalid JSON/HTTP 400, `configOverride` priority, cyclic dependency stripping) AND add tests verifying:
1. Conditional repair triggers **1** extra call (and sets `repaired: true`) *only* when the first output fails validation (`needsRepair === true`), and does **not** trigger a second call when the first output is valid.
2. When repair still fails or times out, falls back cleanly without throwing.
3. Grounded `suggestedAssigneeId` and `suggestedBitId` are returned in `tasks` and `usage` is propagated.

- [ ] **Step 2: Run tests to verify new assertions fail**

Run: `npx vitest run tests/ai-decomposer.test.ts`
Expected: FAIL on new repair/grounding/SDK tests.

- [ ] **Step 3: Implement `src/lib/ai/decomposer.ts`, update `src/lib/ai-decomposer.ts`, `/api/ai/decompose/route.ts`, and `ai-decompose-modal.tsx`**

- `src/lib/ai/decomposer.ts`: Build context (using passed `groundedContext` or `compactContextData` fallback when called standalone in unit tests), call `runStructuredObject({ tier: "decomposer", ... })`, run `validateAndGroundTasks`, optionally run 1 `runStructuredObject({ tier: "repair", ... })` if `needsRepair`, aggregate `usage`, and fall back to `buildFallbackBreakdown` on error.
- `src/lib/ai-decomposer.ts`: Re-export `decomposeGoalToTasks`, `ProposedTask`, `DecomposeResult`, `AiConfigOverride`.
- `src/app/api/ai/decompose/route.ts`: Call `buildDecomposeContextFromDb` with `ctx.permissions`, `ctx.activeTerm?.id ?? null`, `bit`, `parsed.data.tagId`, `parsed.data.targetDeadline`, and pass `groundedContext`, `isSecretary: ctx.permissions.isSecretary`, `coordinatedBitIds: ctx.permissions.coordinatedBitIds` to `decomposeGoalToTasks`.
- `src/components/tasks/ai-decompose-modal.tsx:96-119`: Read `t.suggestedBitId` / `t.suggestedAssigneeId` so `bitId: t.suggestedBitId ?? matchedBit?.id ?? bitId` and `assigneeId: t.suggestedAssigneeId ?? ""`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/ai-decomposer.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/ai/decomposer.ts src/lib/ai-decomposer.ts src/app/api/ai/decompose/route.ts src/components/tasks/ai-decompose-modal.tsx tests/ai-decomposer.test.ts
git commit -m "feat(ai): wire grounded context, validator, and conditional repair into goal decomposer"
```

---

### Task 5: Upgraded Command Router & `/api/ai/command`

**Files:**
- Create: `src/lib/ai/command-router.ts`
- Modify: `src/app/api/ai/command/route.ts`
- Test: `tests/ai-command.test.ts`

**Interfaces:**
- Consumes: `provider.ts` (`runStructuredObject` with tier `"router"`), `prompts.ts` (`buildCommandPrompts`)
- Produces:
  - `routeAiCommand(input: { query: string; bits: GroundedBit[]; members: Array<{ id: string; fullName: string }>; tags: Array<{ id: string; name: string }>; configOverride?: AiConfigOverride }): Promise<AiCommandResponse>`
  - `heuristicCommandParse(query, bits, members, tags): AiCommandResponse`

- [ ] **Step 1: Write the failing tests in `tests/ai-command.test.ts`**

Write tests asserting:
1. Single action query (`"طراحی پوستر معارفه"`) resolves `intent: "create_task"` and grounds `bitId` to `BitMedia` (using bit descriptions) without hallucinating unknown `assigneeId`.
2. Multi-step event query (`"برگزاری مسابقه برنامه‌نویسی پاییزه"`) resolves `intent: "create_project"` with `confidence: "llm"` and `usage`.
3. Invalid/missing API key or upstream failure falls back cleanly to `heuristicCommandParse` (`confidence: "heuristic"`) without throwing.
4. LLM returning an unknown `bitName` or unknown `assigneeName` gets safely nullified (`bitId: null`, `assigneeId: null`).

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/ai-command.test.ts`
Expected: FAIL because `src/lib/ai/command-router.ts` does not exist.

- [ ] **Step 3: Implement `src/lib/ai/command-router.ts` and update `src/app/api/ai/command/route.ts`**

- `command-router.ts`: Define `CommandSchema` with Zod, run `runStructuredObject({ tier: "router", ... })`, ground `bitName`/`assigneeName`/`tagName` using normalized Persian comparison, and keep `heuristicCommandParse` as offline fallback.
- `src/app/api/ai/command/route.ts`: Load `bits` (with `description`), `associationMemberships` + `users`, active `tags`, and `aiSettings`, then delegate to `routeAiCommand`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/ai-command.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/ai/command-router.ts src/app/api/ai/command/route.ts tests/ai-command.test.ts
git commit -m "feat(ai): unify command router on AI SDK with schema validation and bit descriptions"
```

---

### Task 6: Golden Eval Suite & Full System Verification

**Files:**
- Create: `tests/ai-evals.test.ts`
- Modify: `package.json` (add `"test:ai-eval": "AI_EVAL_LIVE=1 vitest run tests/ai-evals.test.ts"` optional script)

**Interfaces:**
- Consumes: `src/lib/ai/context-builder.ts`, `src/lib/ai/validator.ts`, `src/lib/ai/decomposer.ts`, `src/lib/ai/command-router.ts`

- [ ] **Step 1: Write `tests/ai-evals.test.ts` with 8+ Golden Bitok Scenarios**

Cover both deterministic fixture evaluation (always runs in `npm test`) and optional `AI_EVAL_LIVE=1` live-API assertions (skipped cleanly when env flag/key absent):
1. Simple single-person activity (must allow 1–3 tasks, no forced Mentor/Member bloat).
2. `BitEvent` in `BitRoad` needing a poster (`BitMedia` Model A outsourcing).
3. `BitEvent` in `ZeroBit` needing copy review/mentorship (`BitMedia` Model B mentorship, stays on `ZeroBit`).
4. Cross-bit `Association Event` (`معارفه نودانشجویان` / `بیت‌چلنج`) spanning multiple bits.
5. Non-Secretary Coordinator calling `BitChallenge` decompose -> cross-bit `BitMedia` task keeps `suggestedAssigneeId: null`.
6. Duplicate-heavy event -> existing `tagId` tasks are excluded/flagged and not regenerated.
7. Tight `targetDeadline` (5 days) -> all `relativeDaysFromNow <= 5` and prerequisite `<=` dependent.
8. Association without `BitMedia` -> no outsourcing task emitted; stays `"internal"`.

- [ ] **Step 2: Run full test suite, typecheck, and lint**

Run:
- `npm test`
- `npx tsc --noEmit`
- `npm run lint`
Expected: All unit + eval + privacy + permission tests PASS; zero TypeScript or ESLint errors.

- [ ] **Step 3: Commit**

```bash
git add tests/ai-evals.test.ts package.json
git commit -m "test(ai): add Bitok golden eval suite and verify full test/lint/typecheck"
```
