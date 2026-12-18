# Bitok Task Manager — Technical Architecture README

این سند راهنمای فنی معماری، ساختار ماژول‌ها، وابستگی‌ها، جریان‌های کلیدی و ارزیابی توسعه‌پذیری تیمی برای پروژه **Bitok Task Manager** است.

---

## 1. نمای کلی معماری (High-Level Architecture)

بیتوک یک **Full-Stack Monolith** مبتنی بر **Next.js 15 App Router** و **TypeScript** است که از **Drizzle ORM** روی **LibSQL / SQLite (Turso / `local.db`)** استفاده می‌کند.

### لایه‌های اصلی سیستم

1. **Frontend Layer (`src/app/(app)/*`, `src/components/*`)**
   - **`providers/app-context.tsx`**: مدیریت وضعیت سراسری کاربر، انجمن فعال، دوره فعال (`selectedTermId`)، لیست بیت‌ها/اعضا و آبجکت `permissions` دریافتی از `/api/auth/me`.
   - **`layout/*`**: پوسته ناوبری (`AppShell`, `TopPill`, `BottomDock`, `CommandPalette`, `NotificationPopover`).
   - **Feature Modules**:
     - `tasks/*`: بورد کانبان (`@dnd-kit`)، جدول تسک، تقویم شمسی (`jalaali-js`)، کشوی جزئیات تسک، مودال تغییر وضعیت و مودال تجزیه هدف با هوش مصنوعی.
     - `events/critical-path-graph.tsx`: گراف مسیر بحرانی (CPM) برای رویدادها.
     - `meetings/*`, `members/*`, `analytics/*`, `ui/*`.

2. **Backend API Layer (`src/app/api/*` — 49 Route Handlers)**
   - **Auth & Invites**: `/api/auth/{login,logout,me,password,register-invite,demo-switch}`, `/api/invites/*`
   - **Organization & Governance**: `/api/associations/*`, `/api/terms/*`, `/api/bits/*`, `/api/members/*`, `/api/tags/*`
   - **Tasks & Workflow**: `/api/tasks/*` (CRUD، ثبت دسته‌جمعی، تغییر وضعیت، ساب‌تسک، کامنت، بازیابی از سطل زباله)
   - **AI**: `/api/ai/decompose`, `/api/settings/ai/*`
   - **Analytics, CPM & Reports**: `/api/analytics/*`, `/api/events/[id]/{critical-path,dependencies}`, `/api/dashboard`, `/api/home`, `/api/reports/{audit,council}`
   - **Collaboration**: `/api/meetings/*`, `/api/messages/*`, `/api/notifications/*`

3. **Core Domain & Shared Libraries (`src/lib/*`)**
   - `auth.ts`: JWT (`jose`, الگوریتم HS256)، هش رمز (`bcryptjs`)، مدیریت کوکی‌های `HttpOnly` (`bitok_session`, `bitok_assoc`).
   - `permissions.ts`: موتور RBAC دوسطحی (`resolveEffectivePermissions`, `getUserPermissions`) و گارد فقط‌خواندنی بودن دوره‌های بسته (`assertTermWritable`).
   - `api-helpers.ts`: بارگذاری یکجای کانتکست احراز هویت، دسترسی‌ها و دوره فعال (`getAuthedContextWithPerms`).
   - `task-rules.ts`: اعتبارسنجی تغییر وضعیت تسک، تشخیص دور در گراف وابستگی (`wouldCreateDependencyCycle`) و آستانه `Overloaded`.
   - `task-queries.ts`: کوئری‌های مشترک Drizzle برای دریافت تسک‌های غنی‌شده.
   - `critical-path.ts`: الگوریتم مسیر بحرانی (Forward/Backward Pass و محاسبه Slack).
   - `workload-analytics.ts`: محاسبه بار کاری اعضا و گلوگاه‌های بیت.
   - `ai-decomposer.ts`: ارتباط با Gemini / OpenAI-compatible با اعتبارسنجی Zod و Fallback داخلی.
   - `audit.ts`: ثبت `audit_logs` و ایجاد `notifications`.

4. **Data Access Layer (`src/db/*`)**
   - `index.ts`: اتصال سینگلتون `@libsql/client` + Drizzle ORM.
   - `schema.ts`: ۱۸ جدول نرمال‌شده با Foreign Key و Indexهای هدفمند (`associations`, `terms`, `users`, `association_memberships`, `bits`, `bit_memberships`, `invite_links`, `tags`, `tasks`, `task_tags`, `subtasks`, `comments`, `notifications`, `audit_logs`, `ai_settings`, `direct_messages`, `task_dependencies`, `meetings`, `meeting_attendees`).
   - `migrate-system.ts`, `seed.ts`, `seed-production.ts`.

---

## 2. مدل معماری تعاملی (LikeC4 DSL)

مدل کامل ماژول‌ها و وابستگی‌های آن‌ها با **LikeC4 DSL** در مسیر زیر تعریف و اعتبارسنجی شده است:

- Config: `docs/architecture/likec4/likec4.config.json`
- Specification: `docs/architecture/likec4/spec.c4`
- Model (Modules & Dependencies): `docs/architecture/likec4/model.c4`
- Views (Landscape, Containers, Frontend, Backend API, Domain Libs): `docs/architecture/likec4/views.c4`

برای مشاهده تعاملی نمودارها در مرورگر:

```bash
npx likec4 serve docs/architecture/likec4
```

برای اعتبارسنجی پس از هر تغییر:

```bash
npx likec4 validate --json --no-layout --file docs/architecture/likec4/spec.c4 --file docs/architecture/likec4/model.c4 --file docs/architecture/likec4/views.c4 docs/architecture/likec4
```

---

## 3. نمودار فرآیندهای کلیدی (Archify Interactive Workflows)

سه فرآیند اصلی سیستم به‌صورت مجزا با **Archify** تولید و اعتبارسنجی شده‌اند:

1. **احراز هویت، کانتکست چندانجمنی و دعوت‌نامه (Auth & Onboarding):**
   `.archify/workflow-auth-onboarding-20261215-163500/auth-onboarding.html`
2. **چرخه حیات تسک، تایید درخواست وقفه و رفع مانع (Task Lifecycle & Approval):**
   `.archify/workflow-task-lifecycle-20261215-163500/task-lifecycle.html`
3. **تجزیه هدف با هوش مصنوعی و محاسبه مسیر بحرانی (AI Decompose & CPM):**
   `.archify/workflow-ai-cpm-20261215-163500/ai-cpm-flow.html`

---

## 4. ارزیابی فنی برای توسعه تیمی و آینده

| بُعد ارزیابی | وضعیت فعلی | ریسک در توسعه همزمان | پیشنهاد بهبود |
|---|---|---|---|
| **جداسازی لایه‌ها (SoC)** | متوسط رو به خوب (`src/lib` تمیز است، اما Route Handlerها مستقیماً به Drizzle کوئری می‌زنند) | تداخل در Routeها و تکرار منطق کوئری | افزودن لایه Service/Repository بین `api/*` و `db/schema.ts` |
| **معماری RBAC** | متمرکز در `permissions.ts` اما Enum نقش‌ها در `schema.ts`، `constants.ts` و `app-context.tsx` تکرار شده | تغییر نقش‌ها نیاز به هماهنگی DB + Backend + UI دارد | انتقال به Permission-driven UI (ارسال Capabilityها از بک‌اند به‌جای چک کردن نام نقش در UI) |
| **استقلال فرانت از بک‌اند** | خوب (ارتباط از طریق REST JSON + Zod) | تغییر UI به بک‌اند آسیب نمی‌زند؛ اما تغییر Contract API بدون تایپ مشترک خطا می‌دهد | تعریف DTO/Contract مشترک در `src/types/api.ts` |
| **استقلال بک‌اند از دیتابیس** | **پایین (Coupling مستقیم)** | تغییر نام/ساختار ستون‌ها در `schema.ts` مستقیماً Route Handlerها را می‌شکند | استفاده از Drizzle Migrationهای نسخه‌بندی‌شده + جداسازی Data Access در `src/repositories/*` |
