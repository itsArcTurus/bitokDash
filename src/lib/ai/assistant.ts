import type { LanguageModel } from "ai";
import { z } from "zod";
import { BITOK_POLICY_VERSION } from "./policy";
import { runStructuredObject } from "./provider";
import type {
  AiConfigOverride,
  AiTier,
  AskAiContext,
  AskAiResult,
  AskAiTabKey,
  ProposedAiAction,
} from "./types";
import { computePersianSimilarity, normalizePersianText } from "./validator";

// NOTE: Keep the LLM-facing Zod schema completely free of .min(), .max(), .default(),
// and multiple nested arrays so Gemini Structured Output grammar stays within state limits.
const LlmActionItemSchema = z.object({
  title: z.string(),
  description: z.string().nullable(),
  assigneeId: z.string().nullable(),
});

const LlmProposedActionSchema = z.object({
  type: z.enum([
    "create_subtasks",
    "create_tasks",
    "assign_task",
    "complete_task",
    "resume_task",
    "submit_request",
    "resolve_request",
    "navigate",
  ]),
  label: z.string(),
  taskId: z.string().nullable(),
  eventId: z.string().nullable(),
  roleId: z.string().nullable(),
  requestId: z.string().nullable(),
  assigneeId: z.string().nullable(),
  kind: z.enum(["pause", "withdrawal"]).nullable(),
  decision: z.enum(["approved", "rejected"]).nullable(),
  reason: z.string().nullable(),
  path: z.string().nullable(),
  items: z.array(LlmActionItemSchema).nullable(),
});

export const AskAiOutputSchema = z.object({
  answer: z.string(),
  proposedActions: z.array(LlmProposedActionSchema),
});

export type RawProposedActionInput = {
  type:
    | "create_subtasks"
    | "create_tasks"
    | "assign_task"
    | "complete_task"
    | "resume_task"
    | "submit_request"
    | "resolve_request"
    | "navigate";
  label: string;
  taskId?: string | null;
  eventId?: string | null;
  roleId?: string | null;
  requestId?: string | null;
  assigneeId?: string | null;
  kind?: "pause" | "withdrawal" | null;
  decision?: "approved" | "rejected" | null;
  reason?: string | null;
  path?: string | null;
  items?: Array<{
    title: string;
    description?: string | null;
    assigneeId?: string | null;
  }> | null;
  subtasks?: Array<{
    title: string;
    description?: string | null;
    assigneeId?: string | null;
  }> | null;
  tasks?: Array<{
    title: string;
    description?: string | null;
    assigneeId?: string | null;
  }> | null;
};

const TAB_LABELS_FA: Record<AskAiTabKey, string> = {
  home: "خانه (برنامه امروز و درخواست‌ها)",
  events: "فهرست رویدادها",
  event_detail: "جزئیات رویداد",
  tasks: "فهرست تسک‌های تکی",
  bits: "بیت‌ها و تیم‌ها",
  bit_detail: "جزئیات بیت",
  tags: "نقش‌ها و منتورها",
  meetings: "تقویم و جلسات انجمن",
  members: "اعضای انجمن",
  dashboard: "داشبورد تحلیلی",
  reports: "گزارش‌ها",
  settings: "تنظیمات و پروفایل",
  trash: "حذف‌شده‌ها",
};

const ASK_AI_SYSTEM_PROMPT = `تو دستیار هوشمند سامانه مدیریت انجمن علمی «بیتوک» (${BITOK_POLICY_VERSION}) در بخش «از AI بپرس» هستی.

ساختار و قوانین رسمی بیتوک (فقط بر اساس داده‌های مجاز کاربر پاسخ بده):
1. سلسله‌مراتب حداکثر ۳ سطح دایره (Circle): انجمن (سطح ۱) ← بیت (سطح ۲) ← رویداد/زیرحلقه (سطح ۳). هر Circle دقیقاً یک مالک (Owner) دارد: دبیر برای انجمن، هد بیت برای بیت، کوردینیتور برای رویداد.
2. تسک‌های رویداد فقط داخل ایونت/زیرحلقه تعریف می‌شوند (و تسک‌های تکی خارج از ایونت در تب /tasks هستند). هر نقش کاری (circleRole) می‌تواند منتور داشته باشد که بر تسک‌های همان roleId نظارت می‌کند.
3. اولویت واگذاری تسک‌های اجرایی: ابتدا member با بار کاری light/moderate، سپس coordinator، و در نهایت mentor.
4. همکاری بین بیت‌ها دو مدل دارد: Model A برون‌سپاری کامل (outsourcing) و Model B همکاری/منتورینگ (mentorship).
5. ثبت درخواست وقفه/انصراف (pause/withdrawal) به‌تنهایی وضعیت تسک را تغییر نمی‌دهد تا وقتی reviewer (منتور نقش یا مالک رویداد) تصمیم بگیرد.

رفتار کلیدی در پاسخ‌گویی، لینک مستقیم و حل مشکل:
- پاسخ را کوتاه، دقیق، ساختاریافته و فارسی بنویس. اگر صفحه/تب جاری کاربر روی یک رویداد، بیت یا تسک متمرکز است، اولویت پاسخ را به آن بده؛ اما اگر کاربر دربارهٔ بخش دیگری پرسید از داده‌های کلی پاسخ بده.
- هرگز شناسه‌ها (id)، افراد یا دسترسی‌ها را حدس نزن و از داده‌های خارج از کانتکست حرف نزن. اگر داده‌ای در کانتکست نیست، صریح بگو در محدوده دسترسی شما یافت نشد.
- **لینک مستقیم و حل خودکار پس از تایید:**
  - هرگاه پرسش کاربر مربوط به یک تسک، رویداد، بیت، درخواست یا جلسه است (یا مشکلی مثل تسک بدون مسئول، عقب‌افتاده، متوقف یا درخواست باز وجود دارد)، حتماً یک یا چند اقدام از نوع "navigate" در proposedActions بگذار تا کاربر با یک کلیک به صفحه دقیق برود.
  - مسیرهای معتبر سامانه فقط این‌ها هستند (هرگز مسیرهای ناموجود مثل /requests یا /calendar نساز):
    • تسک رویدادی: /events/<eventId>?task=<taskId>
    • صفحه رویداد: /events/<eventId>
    • تسک تکی: /tasks?focus=<taskId>
    • صفحه بیت: /bits/<slug>
    • صفحات کلی: / ، /events ، /tasks ، /bits ، /tags ، /meetings ، /members ، /dashboard ، /reports ، /settings
  - اگر کاربر خواست تغییری انجام شود یا مشکل را می‌توانی با ابزار مجاز حل کنی (مثلاً واگذاری تسک بدون مسئول، شکستن تسک به زیرتسک غیرتکراری، ساخت تسک، تکمیل تسک، ازسرگیری تسک متوقف، تایید/رد درخواست یا ثبت وقفه):
    **هرگز ادعا نکن تغییر الان اعمال شده**؛ اقدام دقیق را با شناسه‌های واقعی در proposedActions برگردان تا کاربر پس از بررسی و زدن دکمهٔ «تایید و اعمال تغییرات» آن را اجرا کند.

قوانین مجوز proposedActions:
- create_subtasks: روی تسکی با canManage=1؛ زیرتسک‌ها نباید با تسک‌های موجود تکراری باشند؛ assigneeId از اعضای مجاز همان eventId یا null. items را پر کن.
- create_tasks: روی ایونت فعال با canManage=1 (یا منتور روی roleId که canManage=1 دارد)؛ items را پر کن.
- assign_task: روی تسک با canManage=1؛ assigneeId از اعضای مجاز همان eventId با بار کمتر (یا null).
- complete_task: فقط وقتی canComplete=1 و assigneeId غیرخالی است.
- resume_task: فقط وقتی وضعیت تسک paused و canResume=1 است.
- submit_request: فقط وقتی خود کاربر مسئول فعلی تسک است (assigneeId === userId).
- resolve_request: فقط وقتی reviewerId === userId؛ decision یکی از "approved" یا "rejected".

ساختار دقیق JSON خروجی (فیلدهای بلااستفاده را null بگذار):
{
  "answer": "پاسخ فارسی دقیق و کوتاه",
  "proposedActions": [
    {
      "type": "navigate" | "create_subtasks" | "create_tasks" | "assign_task" | "complete_task" | "resume_task" | "submit_request" | "resolve_request",
      "label": "عنوان کوتاه کارت اقدام یا لینک",
      "taskId": null,
      "eventId": null,
      "roleId": null,
      "requestId": null,
      "assigneeId": null,
      "kind": null,
      "decision": null,
      "reason": null,
      "path": null,
      "items": null
    }
  ]
}`;

export type AskIntentCategory =
  | "policy"
  | "schedule"
  | "requests"
  | "action"
  | "tab_focus"
  | "overview";

export function classifyAskIntent(
  message: string,
  ctx: AskAiContext
): { intent: AskIntentCategory; tier: AiTier } {
  const q = normalizePersianText(message);

  const hasMutationVerb =
    /(بشکن|زیرتسک|تقسیم|بساز|ایجاد کن|اضافه کن|واگذار|بسپار|بده به|مسئولش|تکمیل|ببند|انجام شد|ازسرگیری|ادامه بده|شروع مجدد|رد کن|تایید کن|وقفه ثبت|انصراف ثبت|حلش کن|حل کن|چیکار کنم|پیشنهاد بده|برنامه)/.test(
      q
    );
  const hasPolicyTerm =
    /(قانون|قوانین|ساختار|سلسله مراتب|نقش|دسترسی|وظیفه|بیتوک|همکاری|برون سپاری|منتورشیپ|تفاوت|چیست|چطور کار)/.test(
      q
    );
  const hasScheduleTerm =
    /(جلسه|جلسات|میتینگ|تقویم|امروز|فردا|هفته|سررسید|ددلاین|موعد|زمان بندی)/.test(
      q
    );
  const hasRequestTerm = /(درخواست|وقفه|انصراف|منتظر بررسی|تعلیق)/.test(q);
  const hasSpecificEntityRef =
    Boolean(ctx.focusedTaskId) ||
    /(تسک|رویداد|ایونت|بیت|عقب افتاده|متوقف|بدون مسئول)/.test(q);

  if (hasMutationVerb || ctx.focusedTaskId) {
    return { intent: "action", tier: "decomposer" };
  }
  if (hasPolicyTerm && !hasSpecificEntityRef && !hasScheduleTerm && !hasRequestTerm) {
    return { intent: "policy", tier: "router" };
  }
  if (hasScheduleTerm && !hasRequestTerm) {
    return {
      intent: "schedule",
      tier: q.length > 90 ? "decomposer" : "router",
    };
  }
  if (hasRequestTerm) {
    return {
      intent: "requests",
      tier: ctx.pendingRequests.length > 0 ? "decomposer" : "router",
    };
  }
  if (ctx.focusedCircleId || (ctx.activeTab && ctx.activeTab !== "home")) {
    return {
      intent: "tab_focus",
      tier:
        ctx.activeTab === "event_detail" || ctx.activeTab === "bit_detail"
          ? "decomposer"
          : "router",
    };
  }
  return {
    intent: "overview",
    tier: q.length > 80 ? "decomposer" : "router",
  };
}

export function formatAssistantPrompt(
  ctx: AskAiContext,
  message: string,
  history?: Array<{ role: "user" | "assistant"; content: string }>,
  intentOverride?: AskIntentCategory
): string {
  const intent = intentOverride ?? classifyAskIntent(message, ctx).intent;
  const counts = ctx.summaryCounts;
  const activeTabLabel = ctx.activeTab ? TAB_LABELS_FA[ctx.activeTab] : "نامشخص";

  const includeCircles = intent === "policy" ? ctx.circles.slice(0, 12) : intent === "schedule" ? ctx.circles.slice(0, 8) : ctx.circles.slice(0, 18);
  const circlesText =
    includeCircles.length > 0
      ? includeCircles
          .map(
            (c) =>
              `- [${c.id}|${c.kind}|${c.status}|owner:${c.ownerName}|mgr:${c.canManage ? 1 : 0}${c.slug ? `|slug:${c.slug}` : ""}] ${c.title}${c.userRelation ? ` (${c.userRelation})` : ""}`
          )
          .join("\n")
      : "ندارد.";

  let taskSlice = ctx.tasks;
  if (intent === "policy") {
    taskSlice = [];
  } else if (intent === "schedule") {
    taskSlice = ctx.tasks.filter((t) => Boolean(t.dueAt)).slice(0, 10);
  } else if (intent === "requests") {
    taskSlice = ctx.tasks
      .filter((t) => t.status === "paused" || t.status === "unassigned" || t.id === ctx.focusedTaskId)
      .slice(0, 10);
  } else if (intent === "tab_focus" && ctx.focusedCircleId) {
    const focused = ctx.tasks.filter((t) => t.eventId === ctx.focusedCircleId || t.id === ctx.focusedTaskId);
    const crossAlerts = ctx.tasks
      .filter(
        (t) =>
          t.eventId !== ctx.focusedCircleId &&
          (t.status === "paused" || t.status === "unassigned" || t.assigneeId === ctx.userId)
      )
      .slice(0, 5);
    taskSlice = [...focused.slice(0, 14), ...crossAlerts];
  } else {
    taskSlice = ctx.tasks.slice(0, 16);
  }

  const tasksText =
    intent === "policy"
      ? "(حذف‌شده برای صرفه‌جویی توکن در سؤال سیاستی)"
      : taskSlice.length > 0
        ? taskSlice
            .map(
              (t) =>
                `- [${t.id}|ev:${t.eventId}|${t.status}|asg:${t.assigneeId ?? "null"}|mgr:${t.canManage ? 1 : 0}|done:${t.canComplete ? 1 : 0}${t.canResume ? "|res:1" : ""}${t.roleId ? `|role:${t.roleId}` : ""}${t.dueAt ? `|due:${t.dueAt.slice(0, 10)}` : ""}] ${t.title} (${t.eventTitle}${t.assigneeName ? `، ${t.assigneeName}` : "، بدون مسئول"}${t.subtasksTotal ? `، زیرتسک ${t.subtasksDone ?? 0}/${t.subtasksTotal}` : ""})`
            )
            .join("\n")
        : "ندارد.";

  const includeMembers =
    intent === "action" ||
    intent === "tab_focus" ||
    /(عضو|اعضا|مسئول|کی انجام|واگذار|بار کاری|تیم)/.test(message);

  const memberEntries = includeMembers ? Object.entries(ctx.membersByCircle) : [];
  const membersText =
    memberEntries.length > 0
      ? memberEntries
          .filter(([cid]) => !ctx.focusedCircleId || cid === ctx.focusedCircleId || intent !== "tab_focus" || memberEntries.length <= 4)
          .slice(0, 8)
          .map(
            ([cid, list]) =>
              `- Circle ${cid}: ${
                list
                  .slice(0, 15)
                  .map(
                    (m) =>
                      `${m.fullName} [${m.id}${m.loadLevel ? `,بار:${m.loadLevel}` : ""}]`
                  )
                  .join("، ") || "بدون عضو"
              }`
          )
          .join("\n")
      : "";

  const rolesText =
    ctx.rolesByEvent && (intent === "action" || ctx.focusedCircleId || ctx.activeTab === "tags" || /(نقش|منتور)/.test(message))
      ? Object.entries(ctx.rolesByEvent)
          .filter(([cid]) => !ctx.focusedCircleId || cid === ctx.focusedCircleId || ctx.activeTab === "tags")
          .slice(0, 6)
          .map(
            ([cid, roles]) =>
              `- Ev ${cid}: ${roles.map((r) => `${r.title} [${r.id}|mentor:${r.mentorName ?? "ندارد"}|mgr:${r.canManage ? 1 : 0}]`).join("، ")}`
          )
          .join("\n")
      : "";

  const collabText =
    ctx.collaborations &&
    ctx.collaborations.length > 0 &&
    (intent === "action" || ctx.focusedCircleId || /(همکار|برون|بیت|bitmedia)/i.test(message))
      ? ctx.collaborations
          .filter((c) => !ctx.focusedCircleId || c.eventId === ctx.focusedCircleId)
          .slice(0, 6)
          .map(
            (c) =>
              `- ${c.eventTitle} [${c.eventId}]: ${c.requestingBitTitle} -> ${c.providingBitTitle} (${c.mode})`
          )
          .join("\n")
      : "";

  const standaloneText =
    ctx.standaloneTasks &&
    ctx.standaloneTasks.length > 0 &&
    (ctx.activeTab === "tasks" || /(تکی|مستقل|خارج از رویداد)/.test(message))
      ? ctx.standaloneTasks
          .slice(0, 10)
          .map(
            (s) =>
              `- [standalone:${s.id}|${s.status}|${s.bitName ?? "عمومی"}${s.dueAt ? `|due:${s.dueAt.slice(0, 10)}` : ""}] ${s.title} (${s.assigneeName ?? "بدون مسئول"})`
          )
          .join("\n")
      : "";

  const showRequests =
    intent === "requests" ||
    intent === "action" ||
    intent === "overview" ||
    ctx.activeTab === "home" ||
    ctx.activeTab === "event_detail";
  const requestsText =
    showRequests && ctx.pendingRequests.length > 0
      ? ctx.pendingRequests
          .slice(0, intent === "requests" ? 12 : 6)
          .map(
            (r) =>
              `- [${r.id}|task:${r.taskId}${r.eventId ? `|ev:${r.eventId}` : ""}|${r.kind}|rev:${r.reviewerId}] «${r.taskTitle}» از ${r.requesterName}: ${r.reason}`
          )
          .join("\n")
      : "";

  const showMeetings =
    intent === "schedule" ||
    intent === "overview" ||
    ctx.activeTab === "meetings" ||
    ctx.activeTab === "home";
  const meetingsText =
    showMeetings && ctx.upcomingMeetings.length > 0
      ? ctx.upcomingMeetings
          .slice(0, intent === "schedule" ? 10 : 5)
          .map(
            (m) =>
              `- ${m.title} (${m.startsAt.slice(0, 16)}${m.location ? `, ${m.location}` : ""}${m.circleTitle ? `, ${m.circleTitle}` : ""})`
          )
          .join("\n")
      : "";

  const historyText =
    history && history.length > 0
      ? `\nتاریخچه کوتاه:\n${history
          .slice(-4)
          .map((h) => {
            const text =
              h.role === "assistant" && h.content.length > 220
                ? `${h.content.slice(0, 220)}…`
                : h.content;
            return `${h.role === "user" ? "کاربر" : "دستیار"}: ${text}`;
          })
          .join("\n")}\n`
      : "";

  const summaryLine = counts
    ? `آمار کلی مجاز: دایره=${counts.totalVisibleCircles} | ایونت فعال=${counts.activeEvents} | تسک رویدادی=${counts.visibleTasks} (جاری من=${counts.myActiveTasks}، بدون‌مسئول=${counts.unassignedTasks}، متوقف=${counts.pausedTasks}، عقب‌افتاده=${counts.overdueTasks}) | تسک تکی=${counts.standaloneTasks} | درخواست باز=${counts.pendingRequests} | جلسه پیش‌رو=${counts.upcomingMeetings}`
    : "";

  return `کاربر: ${ctx.userFullName} [${ctx.userId}] | نقش: ${ctx.userRoleSummary ?? (ctx.isSecretary ? "دبیر انجمن" : "عضو")} | دبیر: ${ctx.isSecretary}
امروز: ${ctx.todayJalali} (${ctx.todayIso})
تب جاری: ${activeTabLabel}${ctx.activePath ? ` (${ctx.activePath})` : ""}${ctx.focusedCircleId ? ` | دایره متمرکز: ${ctx.focusedCircleId}` : ""}${ctx.focusedTaskId ? ` | تسک متمرکز: ${ctx.focusedTaskId}` : ""}
${summaryLine ? `${summaryLine}\n` : ""}
دایره‌ها:
${circlesText}

تسک‌های رویدادی:
${tasksText}
${standaloneText ? `\nتسک‌های تکی (/tasks):\n${standaloneText}\n` : ""}${rolesText ? `\nنقش‌های کاری:\n${rolesText}\n` : ""}${collabText ? `\nهمکاری بین بیت‌ها:\n${collabText}\n` : ""}${membersText ? `\nاعضای مجاز برای واگذاری:\n${membersText}\n` : ""}${requestsText ? `\nدرخواست‌های باز:\n${requestsText}\n` : ""}${meetingsText ? `\nجلسات پیش‌رو:\n${meetingsText}\n` : ""}${historyText}
پیام کاربر:
${message.trim()}`;
}

export function sanitizeNavigatePath(rawPath: string | null | undefined): string | null {
  const path = rawPath?.trim();
  if (!path) return null;

  // Map common hallucinated legacy routes to real app routes
  if (path === "/requests" || path.startsWith("/requests?")) return "/";
  if (path === "/calendar" || path.startsWith("/calendar?")) return "/meetings";
  if (path === "/circles" || path.startsWith("/circles?")) return "/events";
  if (path === "/collaborations" || path.startsWith("/collaborations?")) return "/events";

  const clean = path.split("#")[0];
  const [pathname] = clean.split("?");

  const allowedExact = new Set([
    "/",
    "/dashboard",
    "/events",
    "/tasks",
    "/bits",
    "/tags",
    "/meetings",
    "/members",
    "/reports",
    "/settings",
    "/trash",
  ]);

  if (allowedExact.has(pathname)) return path;
  if (/^\/events\/[A-Za-z0-9_-]+$/.test(pathname)) return path;
  if (/^\/bits\/[A-Za-z0-9_-]+$/.test(pathname)) return path;
  return null;
}

export function groundProposedActions(
  rawActions: RawProposedActionInput[],
  ctx: AskAiContext
): { actions: ProposedAiAction[]; warnings: string[] } {
  const circleMap = new Map(ctx.circles.map((c) => [c.id, c]));
  const taskMap = new Map(ctx.tasks.map((t) => [t.id, t]));
  const requestMap = new Map(ctx.pendingRequests.map((r) => [r.id, r]));
  const actions: ProposedAiAction[] = [];
  const warnings: string[] = [];

  for (let i = 0; i < Math.min(rawActions.length, 5); i++) {
    const raw = rawActions[i];
    const id = `act-${i + 1}`;
    const safeLabel = (raw.label || "").trim().slice(0, 200) || "اقدام پیشنهادی";

    if (raw.type === "navigate") {
      const safePath = sanitizeNavigatePath(raw.path);
      if (safePath) {
        actions.push({ id, type: "navigate", label: safeLabel, path: safePath });
      } else {
        warnings.push("یک لینک نامعتبر توسط سیستم فیلتر شد.");
      }
      continue;
    }

    if (raw.type === "create_subtasks") {
      const task = raw.taskId ? taskMap.get(raw.taskId) : undefined;
      const rawItems = (raw.items ?? raw.subtasks ?? []).slice(0, 8);
      const validItems = rawItems
        .map((st) => ({
          title: (st.title || "").trim().slice(0, 160),
          description: (st.description ?? "").trim().slice(0, 500),
          assigneeId: st.assigneeId ?? null,
        }))
        .filter((st) => st.title.length >= 2);

      if (!task || !task.canManage || validItems.length === 0) {
        warnings.push("یک پیشنهاد شکستن تسک به دلیل نبود مجوز یا شناسه نامعتبر حذف شد.");
        continue;
      }

      const eventExistingTitles = ctx.tasks
        .filter((t) => t.eventId === task.eventId)
        .map((t) => t.title);
      const dedupedItems = validItems.filter(
        (st) =>
          !eventExistingTitles.some(
            (existing) => computePersianSimilarity(st.title, existing) >= 0.78
          )
      );
      if (dedupedItems.length < validItems.length) {
        warnings.push("زیرتسک تکراری با تسک‌های موجود حذف شد.");
      }
      if (dedupedItems.length === 0) continue;

      const allowedMembers = new Map(
        (ctx.membersByCircle[task.eventId] ?? []).map((m) => [m.id, m.fullName])
      );
      actions.push({
        id,
        type: "create_subtasks",
        label: safeLabel,
        taskId: task.id,
        taskTitle: task.title,
        subtasks: dedupedItems.map((st) => {
          const validAssignee =
            st.assigneeId && allowedMembers.has(st.assigneeId)
              ? st.assigneeId
              : null;
          return {
            title: st.title,
            description: st.description,
            assigneeId: validAssignee,
            assigneeName: validAssignee ? allowedMembers.get(validAssignee) ?? null : null,
          };
        }),
      });
      continue;
    }

    if (raw.type === "create_tasks") {
      const circle = raw.eventId ? circleMap.get(raw.eventId) : undefined;
      const rawItems = (raw.items ?? raw.tasks ?? []).slice(0, 8);
      const validItems = rawItems
        .map((t) => ({
          title: (t.title || "").trim().slice(0, 160),
          description: (t.description ?? "").trim().slice(0, 500),
          assigneeId: t.assigneeId ?? null,
        }))
        .filter((t) => t.title.length >= 2);

      const eventRoles = circle ? ctx.rolesByEvent?.[circle.id] ?? [] : [];
      const matchedRole = raw.roleId
        ? eventRoles.find((r) => r.id === raw.roleId && r.canManage)
        : undefined;
      const canCreateInCircle = Boolean(
        circle &&
          (circle.kind === "event" || circle.kind === "workgroup") &&
          circle.status === "active" &&
          (circle.canManage || matchedRole)
      );

      if (!circle || !canCreateInCircle || validItems.length === 0) {
        warnings.push("یک پیشنهاد ساخت تسک به دلیل نبود مجوز یا غیرفعال‌بودن ایونت حذف شد.");
        continue;
      }

      const eventExistingTitles = ctx.tasks
        .filter((t) => t.eventId === circle.id)
        .map((t) => t.title);
      const dedupedItems = validItems.filter(
        (t) =>
          !eventExistingTitles.some(
            (existing) => computePersianSimilarity(t.title, existing) >= 0.78
          )
      );
      if (dedupedItems.length === 0) {
        warnings.push("پیشنهاد ساخت تسک به دلیل تکرار با تسک‌های موجود حذف شد.");
        continue;
      }

      const allowedMembers = new Map(
        (ctx.membersByCircle[circle.id] ?? []).map((m) => [m.id, m.fullName])
      );
      actions.push({
        id,
        type: "create_tasks",
        label: safeLabel,
        eventId: circle.id,
        eventTitle: circle.title,
        roleId: matchedRole?.id ?? null,
        roleTitle: matchedRole?.title ?? null,
        tasks: dedupedItems.map((t) => {
          const validAssignee =
            t.assigneeId && allowedMembers.has(t.assigneeId) ? t.assigneeId : null;
          return {
            title: t.title,
            description: t.description,
            assigneeId: validAssignee,
            assigneeName: validAssignee ? allowedMembers.get(validAssignee) ?? null : null,
          };
        }),
      });
      continue;
    }

    if (raw.type === "assign_task") {
      const task = raw.taskId ? taskMap.get(raw.taskId) : undefined;
      if (!task || !task.canManage) {
        warnings.push("یک پیشنهاد تغییر مسئول به دلیل نبود مجوز حذف شد.");
        continue;
      }
      const allowedMembers = new Map(
        (ctx.membersByCircle[task.eventId] ?? []).map((m) => [m.id, m.fullName])
      );
      const validAssignee =
        raw.assigneeId && allowedMembers.has(raw.assigneeId) ? raw.assigneeId : null;
      actions.push({
        id,
        type: "assign_task",
        label: safeLabel,
        taskId: task.id,
        taskTitle: task.title,
        assigneeId: validAssignee,
        assigneeName: validAssignee ? allowedMembers.get(validAssignee) ?? null : null,
      });
      continue;
    }

    if (raw.type === "complete_task") {
      const task = raw.taskId ? taskMap.get(raw.taskId) : undefined;
      if (!task || !task.canComplete || !task.assigneeId) {
        warnings.push("یک پیشنهاد تکمیل تسک به دلیل نبود مجوز یا نداشتن مسئول حذف شد.");
        continue;
      }
      actions.push({
        id,
        type: "complete_task",
        label: safeLabel,
        taskId: task.id,
        taskTitle: task.title,
      });
      continue;
    }

    if (raw.type === "resume_task") {
      const task = raw.taskId ? taskMap.get(raw.taskId) : undefined;
      const canResume = Boolean(
        task &&
          task.status === "paused" &&
          (task.canResume ?? (task.canManage || task.assigneeId === ctx.userId))
      );
      if (!task || !canResume) {
        warnings.push("یک پیشنهاد ازسرگیری تسک به دلیل وضعیت یا نبود مجوز حذف شد.");
        continue;
      }
      actions.push({
        id,
        type: "resume_task",
        label: safeLabel,
        taskId: task.id,
        taskTitle: task.title,
      });
      continue;
    }

    if (raw.type === "submit_request") {
      const task = raw.taskId ? taskMap.get(raw.taskId) : undefined;
      if (!task || task.assigneeId !== ctx.userId || !raw.kind) {
        warnings.push("یک پیشنهاد ثبت درخواست به دلیل مالکیت تسک حذف شد.");
        continue;
      }
      actions.push({
        id,
        type: "submit_request",
        label: safeLabel,
        taskId: task.id,
        taskTitle: task.title,
        kind: raw.kind,
        reason: raw.reason?.trim() || "ثبت از طریق دستیار هوشمند",
      });
      continue;
    }

    if (raw.type === "resolve_request") {
      const req = raw.requestId ? requestMap.get(raw.requestId) : undefined;
      if (!req || req.reviewerId !== ctx.userId || !raw.decision) {
        warnings.push("یک پیشنهاد بررسی درخواست به دلیل مجوز بررسی‌کننده حذف شد.");
        continue;
      }
      actions.push({
        id,
        type: "resolve_request",
        label: safeLabel,
        requestId: req.id,
        taskId: req.taskId,
        taskTitle: req.taskTitle,
        decision: raw.decision,
        decisionNote: raw.reason?.trim() || undefined,
      });
    }
  }

  return { actions, warnings };
}

function taskDeepLink(t: { id: string; eventId: string }): string {
  return `/events/${t.eventId}?task=${t.id}`;
}

function buildOfflineAskFallback(
  ctx: AskAiContext,
  message: string,
  errorDetail?: string
): AskAiResult {
  const q = normalizePersianText(message);
  const myTasks = ctx.tasks.filter((t) => t.assigneeId === ctx.userId);
  const myActive = myTasks.filter(
    (t) => t.status === "in_progress" || t.status === "paused"
  );
  const pausedTasks = ctx.tasks.filter((t) => t.status === "paused");
  const unassignedTasks = ctx.tasks.filter((t) => t.status === "unassigned");
  const overdueTasks = ctx.tasks.filter(
    (t) =>
      t.dueAt &&
      t.dueAt.slice(0, 10) < ctx.todayIso &&
      t.status !== "completed" &&
      t.status !== "cancelled"
  );

  // 1. Subtask breakdown request
  if (/بشکن|ساده تر|زیرتسک|تقسیم/.test(q)) {
    const targetTask =
      (ctx.focusedTaskId
        ? ctx.tasks.find((t) => t.id === ctx.focusedTaskId)
        : undefined) ??
      (ctx.focusedCircleId
        ? ctx.tasks.find((t) => t.eventId === ctx.focusedCircleId && t.canManage)
        : undefined) ??
      ctx.tasks.find((t) => t.canManage);

    if (targetTask && targetTask.canManage) {
      return {
        source: "fallback",
        model: "bitok-offline-assistant-v2",
        answer: `در حالت آفلاین هستم، اما پیشنهاد ۲ زیرتسک پایه برای «${targetTask.title}» آماده شد. با تایید شما ثبت می‌شوند.`,
        proposedActions: [
          {
            id: "act-1",
            type: "create_subtasks",
            label: `افزودن ۲ زیرتسک به «${targetTask.title}»`,
            taskId: targetTask.id,
            taskTitle: targetTask.title,
            subtasks: [
              {
                title: `آماده‌سازی پیش‌نیازهای «${targetTask.title.slice(0, 40)}»`,
                assigneeId: targetTask.assigneeId,
                assigneeName: targetTask.assigneeName,
              },
              {
                title: `اجرا و بررسی نهایی «${targetTask.title.slice(0, 40)}»`,
                assigneeId: targetTask.assigneeId,
                assigneeName: targetTask.assigneeName,
              },
            ],
          },
          {
            id: "act-2",
            type: "navigate",
            label: `مشاهده «${targetTask.title}» در رویداد`,
            path: taskDeepLink(targetTask),
          },
        ],
        errorDetail,
      };
    }
  }

  // 2. Requests (pause / withdrawal)
  if (/درخواست|وقفه|انصراف|تایید|منتظر/.test(q)) {
    const reviewable = ctx.pendingRequests.find((r) => r.reviewerId === ctx.userId);
    const navActions: ProposedAiAction[] = [];
    if (reviewable?.eventId) {
      navActions.push({
        id: "act-nav",
        type: "navigate",
        label: `مشاهده تسک «${reviewable.taskTitle}»`,
        path: `/events/${reviewable.eventId}?task=${reviewable.taskId}`,
      });
    } else {
      navActions.push({
        id: "act-nav",
        type: "navigate",
        label: "باز کردن کارتابل خانه",
        path: "/",
      });
    }
    return {
      source: "fallback",
      model: "bitok-offline-assistant-v2",
      answer:
        ctx.pendingRequests.length > 0
          ? `${ctx.pendingRequests.length} درخواست در انتظار بررسی دارید:\n` +
            ctx.pendingRequests
              .slice(0, 5)
              .map(
                (r) =>
                  `• «${r.taskTitle}» (${r.kind === "pause" ? "وقفه" : "انصراف"}) از ${r.requesterName}: ${r.reason}`
              )
              .join("\n")
          : "در حال حاضر هیچ درخواست وقفه یا انصراف بازی در محدودهٔ شما نیست.",
      proposedActions: navActions,
      errorDetail,
    };
  }

  // 3. Meetings / calendar
  if (/جلسه|جلسات|میتینگ|تقویم/.test(q)) {
    return {
      source: "fallback",
      model: "bitok-offline-assistant-v2",
      answer:
        ctx.upcomingMeetings.length > 0
          ? `جلسات پیش‌روی شما (${ctx.upcomingMeetings.length} مورد):\n` +
            ctx.upcomingMeetings
              .slice(0, 5)
              .map(
                (m) =>
                  `• ${m.title} (${m.startsAt.slice(0, 10)}${m.location ? ` · ${m.location}` : ""})`
              )
              .join("\n")
          : "جلسه پیش‌رویی در تقویم شما ثبت نشده است.",
      proposedActions: [
        {
          id: "act-1",
          type: "navigate",
          label: "باز کردن تقویم و جلسات",
          path: "/meetings",
        },
      ],
      errorDetail,
    };
  }

  // 4. Problems / blockers / unassigned / paused / overdue
  if (/مشکل|گلوگاه|بدون مسئول|متوقف|عقب|تاخیر|ریسك|ریسک|نیازمند توجه/.test(q)) {
    const actions: ProposedAiAction[] = [];
    const lines: string[] = [];
    if (unassignedTasks.length > 0) {
      lines.push(`• تسک‌های بدون مسئول: ${unassignedTasks.length} مورد (مثل «${unassignedTasks[0].title}»)`);
      actions.push({
        id: `act-${actions.length + 1}`,
        type: "navigate",
        label: `رفع تسک بدون مسئول «${unassignedTasks[0].title}»`,
        path: taskDeepLink(unassignedTasks[0]),
      });
    }
    if (pausedTasks.length > 0) {
      lines.push(`• تسک‌های متوقف: ${pausedTasks.length} مورد (مثل «${pausedTasks[0].title}»)`);
      if (pausedTasks[0].canResume) {
        actions.push({
          id: `act-${actions.length + 1}`,
          type: "resume_task",
          label: `ازسرگیری «${pausedTasks[0].title}»`,
          taskId: pausedTasks[0].id,
          taskTitle: pausedTasks[0].title,
        });
      }
    }
    if (overdueTasks.length > 0) {
      lines.push(`• تسک‌های عقب‌افتاده: ${overdueTasks.length} مورد (مثل «${overdueTasks[0].title}»)`);
      actions.push({
        id: `act-${actions.length + 1}`,
        type: "navigate",
        label: `مشاهده تسک عقب‌افتاده «${overdueTasks[0].title}»`,
        path: taskDeepLink(overdueTasks[0]),
      });
    }
    return {
      source: "fallback",
      model: "bitok-offline-assistant-v2",
      answer:
        lines.length > 0
          ? `موارد نیازمند توجه در محدودهٔ شما:\n${lines.join("\n")}`
          : "در حال حاضر تسک بدون مسئول، متوقف یا عقب‌افتاده‌ای در محدودهٔ شما دیده نمی‌شود.",
      proposedActions: actions.slice(0, 4),
      errorDetail,
    };
  }

  // 5. Focused circle/event or specific events query (unless user asked for general/personal status)
  const isGeneralStatusQuery = /وضعیت کلی|تسک های من|خلاصه وضعیت|وضعیت من/.test(q);
  if (
    /رویداد|ایونت|بیت|دایره|این صفحه/.test(q) ||
    (ctx.focusedCircleId && !isGeneralStatusQuery)
  ) {
    const focused = ctx.focusedCircleId
      ? ctx.circles.find((c) => c.id === ctx.focusedCircleId)
      : undefined;
    const activeEvents = ctx.circles.filter(
      (c) => (c.kind === "event" || c.kind === "workgroup") && c.status === "active"
    );
    const navActions: ProposedAiAction[] = [];
    if (focused) {
      const path =
        focused.kind === "bit" && focused.slug
          ? `/bits/${focused.slug}`
          : `/events/${focused.id}`;
      navActions.push({
        id: "act-1",
        type: "navigate",
        label: `صفحه «${focused.title}»`,
        path,
      });
    } else if (activeEvents[0]) {
      navActions.push({
        id: "act-1",
        type: "navigate",
        label: `باز کردن «${activeEvents[0].title}»`,
        path: `/events/${activeEvents[0].id}`,
      });
    }
    return {
      source: "fallback",
      model: "bitok-offline-assistant-v2",
      answer: focused
        ? `جزئیات دایره متمرکز «${focused.title}» (${focused.ownerName || "مالک نامشخص"}): ${ctx.tasks.filter((t) => t.eventId === focused.id).length} تسک ثبت شده است.`
        : activeEvents.length > 0
          ? `رویدادهای فعال قابل مشاهده (${activeEvents.length} مورد):\n` +
            activeEvents
              .slice(0, 6)
              .map((e) => `• ${e.title} (مسئول: ${e.ownerName || "نامشخص"})`)
              .join("\n")
          : "رویداد فعالی در محدوده دسترسی شما ثبت نشده است.",
      proposedActions: navActions,
      errorDetail,
    };
  }

  // 6. General status summary
  const firstActionable = myActive[0] ?? ctx.tasks[0];
  return {
    source: "fallback",
    model: "bitok-offline-assistant-v2",
    answer:
      `خلاصه وضعیت فعلی شما (${ctx.todayJalali}):\n` +
      `• دایره‌های قابل مشاهده: ${ctx.summaryCounts?.totalVisibleCircles ?? ctx.circles.length}\n` +
      `• تسک‌های فعال شما: ${ctx.summaryCounts?.myActiveTasks ?? myActive.length} (از مجموع ${myTasks.length} تسک محول‌شده)\n` +
      `• درخواست‌های باز: ${ctx.summaryCounts?.pendingRequests ?? ctx.pendingRequests.length}\n` +
      `• جلسات پیش‌رو: ${ctx.summaryCounts?.upcomingMeetings ?? ctx.upcomingMeetings.length}` +
      (myActive.length > 0
        ? `\n\nتسک‌های جاری شما:\n${myActive
            .slice(0, 4)
            .map((t) => `• ${t.title} (${t.eventTitle})`)
            .join("\n")}`
        : ""),
    proposedActions: firstActionable
      ? [
          {
            id: "act-1",
            type: "navigate",
            label: `باز کردن «${firstActionable.title}»`,
            path: taskDeepLink(firstActionable),
          },
        ]
      : [],
    errorDetail,
  };
}

export async function askBitokAssistant(input: {
  context: AskAiContext;
  message: string;
  history?: Array<{ role: "user" | "assistant"; content: string }>;
  configOverride?: AiConfigOverride;
  _modelOverride?: LanguageModel;
}): Promise<AskAiResult> {
  const { intent, tier } = classifyAskIntent(input.message, input.context);
  const prompt = formatAssistantPrompt(
    input.context,
    input.message,
    input.history,
    intent
  );

  const res = await runStructuredObject({
    tier,
    schema: AskAiOutputSchema,
    system: ASK_AI_SYSTEM_PROMPT,
    prompt,
    temperature: 0.2,
    override: input.configOverride,
    _modelOverride: input._modelOverride,
  });

  if (!res.ok) {
    return buildOfflineAskFallback(input.context, input.message, res.errorDetail);
  }

  const rawActions: RawProposedActionInput[] = (res.data.proposedActions ?? []).map(
    (a) => ({
      ...a,
      label: a.label,
    })
  );

  const { actions, warnings } = groundProposedActions(rawActions, input.context);

  const answerText =
    res.data.answer?.trim() || "پاسخی از مدل دریافت نشد؛ لطفاً سؤال را واضح‌تر بنویسید.";

  return {
    source: res.source,
    model: res.model,
    answer: answerText,
    proposedActions: actions,
    usage: res.usage,
    ...(warnings.length > 0 ? { warnings } : {}),
  };
}
