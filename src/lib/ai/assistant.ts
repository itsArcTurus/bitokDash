import type { LanguageModel } from "ai";
import { z } from "zod";
import { BITOK_POLICY_VERSION } from "./policy";
import { runStructuredObject } from "./provider";
import type {
  AiConfigOverride,
  AskAiContext,
  AskAiResult,
  ProposedAiAction,
} from "./types";

const RawSubtaskItemSchema = z.object({
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(500).optional().default(""),
  assigneeId: z.string().nullable().optional().default(null),
});

const RawProposedActionSchema = z.object({
  type: z.enum([
    "create_subtasks",
    "create_tasks",
    "assign_task",
    "complete_task",
    "submit_request",
    "navigate",
  ]),
  label: z.string().trim().min(2).max(200),
  taskId: z.string().nullable().optional(),
  eventId: z.string().nullable().optional(),
  assigneeId: z.string().nullable().optional(),
  kind: z.enum(["pause", "withdrawal"]).nullable().optional(),
  reason: z.string().nullable().optional(),
  path: z.string().nullable().optional(),
  subtasks: z.array(RawSubtaskItemSchema).max(8).optional(),
  tasks: z.array(RawSubtaskItemSchema).max(8).optional(),
});

export const AskAiOutputSchema = z.object({
  answer: z.string().trim().min(2),
  proposedActions: z.array(RawProposedActionSchema).max(5).default([]),
});

const ASK_AI_SYSTEM_PROMPT = `تو دستیار هوشمند سامانه مدیریت انجمن علمی «بیتوک» (${BITOK_POLICY_VERSION}) در بخش «از AI بپرس» هستی.
وظایف تو:
1. پاسخ دقیق، کوتاه و فارسی به پرسش‌های کاربر دربارهٔ وضعیت تسک‌ها، دایره‌ها (Circles)، درخواست‌های وقفه/انصراف، جلسات و قوانین بیتوک (سقف ۳ سطح دایره، تک‌مالک‌بودن هر Circle، وابستگی تسک به ایونت، مدل‌های همکاری BitMedia).
2. اگر کاربر خواست تغییری انجام شود (مثل «این تسک را به زیرتسک بشکن»، «این تسک را به فلانی بده»، «تکمیلش کن»، «درخواست وقفه ثبت کن»)، **هرگز ادعا نکن تغییر همین الان اعمال شده**؛ بلکه اقدام پیشنهادی را در «proposedActions» برگردان تا کاربر پس از بررسی، دکمهٔ «تایید و اعمال تغییرات» را بزند.

قوانین سخت‌گیرانه ضدتوهم و دسترسی:
- فقط و دقیقاً از شناسه‌ها (id) موجود در کانتکست ارائه‌شده استفاده کن. هرگز taskId، eventId یا assigneeId حدس نزن یا اختراع نکن.
- برای create_subtasks یا create_tasks یا assign_task فقط روی تسک‌ها/ایونت‌هایی پیشنهاد بده که canManage: true دارند و assigneeId فقط از membersByCircle همان ایونت باشد (یا null).
- برای complete_task فقط وقتی canComplete: true است پیشنهاد بده.
- برای submit_request فقط روی تسک‌هایی که خود کاربر مسئول فعلی آن‌هاست (assigneeId === userId) پیشنهاد بده.
- اگر اطلاعاتی در کانتکست نیست، صریح بگو در داده‌های قابل دسترسی شما یافت نشد.

خروجی را دقیقاً با ساختار JSON زیر برگردان:
{
  "answer": "پاسخ روشن و فارسی به کاربر",
  "proposedActions": [
    {
      "type": "create_subtasks" | "create_tasks" | "assign_task" | "complete_task" | "submit_request" | "navigate",
      "label": "توضیح کوتاه فارسی برای کارت تایید کاربر",
      "taskId": "شناسه تسک در صورت نیاز یا null",
      "eventId": "شناسه ایونت در صورت نیاز یا null",
      "assigneeId": "شناسه عضو مجاز یا null",
      "kind": "pause" | "withdrawal" | null,
      "reason": "دلیل درخواست در صورت نیاز یا null",
      "path": "/مسیر در صورت navigate یا null",
      "subtasks": [{ "title": "...", "description": "...", "assigneeId": null }],
      "tasks": [{ "title": "...", "description": "...", "assigneeId": null }]
    }
  ]
}`;

function formatAssistantPrompt(
  ctx: AskAiContext,
  message: string,
  history?: Array<{ role: "user" | "assistant"; content: string }>
): string {
  const circlesText =
    ctx.circles.length > 0
      ? ctx.circles
          .map(
            (c) =>
              `- [${c.id}] ${c.title} (${c.kind}, وضعیت: ${c.status}, Owner: ${c.ownerName}, canManage: ${c.canManage})`
          )
          .join("\n")
      : "دایره‌ای در دسترس نیست.";

  const tasksText =
    ctx.tasks.length > 0
      ? ctx.tasks
          .map(
            (t) =>
              `- [${t.id}] «${t.title}» | ایونت: ${t.eventTitle} [${t.eventId}] | وضعیت: ${t.status} | مسئول: ${t.assigneeName ?? "بدون مسئول"} [${t.assigneeId ?? "null"}] | canManage: ${t.canManage} | canComplete: ${t.canComplete}${t.dueAt ? ` | سررسید: ${t.dueAt.slice(0, 10)}` : ""}`
          )
          .join("\n")
      : "تسکی در دسترس نیست.";

  const membersText = Object.entries(ctx.membersByCircle)
    .map(
      ([cid, list]) =>
        `- Circle ${cid}: ${list.map((m) => `${m.fullName} [${m.id}]`).join("، ") || "بدون عضو"}`
    )
    .join("\n");

  const requestsText =
    ctx.pendingRequests.length > 0
      ? ctx.pendingRequests
          .map(
            (r) =>
              `- [${r.id}] تسک «${r.taskTitle}» (${r.kind}) از ${r.requesterName}: ${r.reason}`
          )
          .join("\n")
      : "درخواست بازی وجود ندارد.";

  const meetingsText =
    ctx.upcomingMeetings.length > 0
      ? ctx.upcomingMeetings
          .map(
            (m) =>
              `- ${m.title} (${m.startsAt.slice(0, 16)}${m.location ? `, ${m.location}` : ""})`
          )
          .join("\n")
      : "جلسه پیش‌رویی ثبت نشده است.";

  const historyText =
    history && history.length > 0
      ? `\nتاریخچه گفتگوی اخیر:\n${history
          .slice(-6)
          .map((h) => `${h.role === "user" ? "کاربر" : "دستیار"}: ${h.content}`)
          .join("\n")}\n`
      : "";

  return `کاربر فعلی: ${ctx.userFullName} [${ctx.userId}] | دبیر: ${ctx.isSecretary}
تاریخ امروز: ${ctx.todayJalali} (${ctx.todayIso})
${ctx.focusedCircleId ? `Circle متمرکز: ${ctx.focusedCircleId}\n` : ""}${ctx.focusedTaskId ? `Task متمرکز: ${ctx.focusedTaskId}\n` : ""}
دایره‌های قابل مشاهده:
${circlesText}

تسک‌های قابل مشاهده:
${tasksText}

اعضای مجاز دایره‌ها:
${membersText || "فهرست اعضا در دسترس نیست."}

درخواست‌های منتظر بررسی:
${requestsText}

جلسات پیش‌رو:
${meetingsText}
${historyText}
پیام جدید کاربر:
${message.trim()}`;
}

export function groundProposedActions(
  rawActions: z.input<typeof RawProposedActionSchema>[],
  ctx: AskAiContext
): { actions: ProposedAiAction[]; warnings: string[] } {
  const circleMap = new Map(ctx.circles.map((c) => [c.id, c]));
  const taskMap = new Map(ctx.tasks.map((t) => [t.id, t]));
  const actions: ProposedAiAction[] = [];
  const warnings: string[] = [];

  for (let i = 0; i < rawActions.length; i++) {
    const raw = rawActions[i];
    const id = `act-${i + 1}`;

    if (raw.type === "navigate") {
      const path = raw.path?.trim();
      if (path && path.startsWith("/") && !path.startsWith("//")) {
        actions.push({ id, type: "navigate", label: raw.label, path });
      }
      continue;
    }

    if (raw.type === "create_subtasks") {
      const task = raw.taskId ? taskMap.get(raw.taskId) : undefined;
      if (!task || !task.canManage || !raw.subtasks || raw.subtasks.length === 0) {
        warnings.push("یک پیشنهاد شکستن تسک به دلیل نبود مجوز یا شناسه نامعتبر حذف شد.");
        continue;
      }
      const allowedMembers = new Map(
        (ctx.membersByCircle[task.eventId] ?? []).map((m) => [m.id, m.fullName])
      );
      actions.push({
        id,
        type: "create_subtasks",
        label: raw.label,
        taskId: task.id,
        taskTitle: task.title,
        subtasks: raw.subtasks.map((st) => {
          const validAssignee =
            st.assigneeId && allowedMembers.has(st.assigneeId)
              ? st.assigneeId
              : null;
          return {
            title: st.title,
            description: st.description ?? "",
            assigneeId: validAssignee,
            assigneeName: validAssignee ? allowedMembers.get(validAssignee) ?? null : null,
          };
        }),
      });
      continue;
    }

    if (raw.type === "create_tasks") {
      const circle = raw.eventId ? circleMap.get(raw.eventId) : undefined;
      if (
        !circle ||
        !circle.canManage ||
        (circle.kind !== "event" && circle.kind !== "workgroup") ||
        circle.status !== "active" ||
        !raw.tasks ||
        raw.tasks.length === 0
      ) {
        warnings.push("یک پیشنهاد ساخت تسک به دلیل نبود مجوز یا غیرفعال‌بودن ایونت حذف شد.");
        continue;
      }
      const allowedMembers = new Map(
        (ctx.membersByCircle[circle.id] ?? []).map((m) => [m.id, m.fullName])
      );
      actions.push({
        id,
        type: "create_tasks",
        label: raw.label,
        eventId: circle.id,
        eventTitle: circle.title,
        tasks: raw.tasks.map((t) => {
          const validAssignee =
            t.assigneeId && allowedMembers.has(t.assigneeId) ? t.assigneeId : null;
          return {
            title: t.title,
            description: t.description ?? "",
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
        label: raw.label,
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
        label: raw.label,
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
        label: raw.label,
        taskId: task.id,
        taskTitle: task.title,
        kind: raw.kind,
        reason: raw.reason?.trim() || "ثبت از طریق دستیار هوشمند",
      });
    }
  }

  return { actions, warnings };
}

function buildOfflineAskFallback(
  ctx: AskAiContext,
  message: string,
  errorDetail?: string
): AskAiResult {
  const q = message.trim();
  const myTasks = ctx.tasks.filter((t) => t.assigneeId === ctx.userId);
  const myActive = myTasks.filter(
    (t) => t.status === "in_progress" || t.status === "paused"
  );

  // If user asked to break down a focused task offline, propose 2 simple subtasks
  if (/بشکن|ساده‌تر|زیرتسک|تقسیم/i.test(q)) {
    const targetTask =
      (ctx.focusedTaskId
        ? ctx.tasks.find((t) => t.id === ctx.focusedTaskId)
        : undefined) ?? ctx.tasks.find((t) => t.canManage);

    if (targetTask && targetTask.canManage) {
      return {
        source: "fallback",
        model: "bitok-offline-assistant-v1",
        answer: `پیشنهاد زیرتسک برای «${targetTask.title}» آماده شد. در صورت تایید، دکمهٔ اعمال را بزنید تا ثبت شوند.`,
        proposedActions: [
          {
            id: "act-1",
            type: "create_subtasks",
            label: `افزودن ۲ زیرتسک پیشنهادی به «${targetTask.title}»`,
            taskId: targetTask.id,
            taskTitle: targetTask.title,
            subtasks: [
              {
                title: `آماده‌سازی پیش‌نیازهای «${targetTask.title.slice(0, 40)}»`,
                assigneeId: targetTask.assigneeId,
                assigneeName: targetTask.assigneeName,
              },
              {
                title: `اجرا و بررسی نهایی خروجی «${targetTask.title.slice(0, 40)}»`,
                assigneeId: targetTask.assigneeId,
                assigneeName: targetTask.assigneeName,
              },
            ],
          },
        ],
        errorDetail,
      };
    }
  }

  if (/درخواست|وقفه|انصراف/i.test(q)) {
    return {
      source: "fallback",
      model: "bitok-offline-assistant-v1",
      answer:
        ctx.pendingRequests.length > 0
          ? `در حال حاضر ${ctx.pendingRequests.length} درخواست در انتظار بررسی دارید:\n` +
            ctx.pendingRequests
              .slice(0, 5)
              .map((r) => `• ${r.taskTitle} (${r.kind === "pause" ? "وقفه" : "انصراف"}) از ${r.requesterName}`)
              .join("\n")
          : "در حال حاضر هیچ درخواست وقفه یا انصراف بازی ندارید.",
      proposedActions: [
        {
          id: "act-1",
          type: "navigate",
          label: "مشاهده صفحه درخواست‌ها",
          path: "/requests",
        },
      ],
      errorDetail,
    };
  }

  if (/جلسه|میتینگ|تقویم/i.test(q)) {
    return {
      source: "fallback",
      model: "bitok-offline-assistant-v1",
      answer:
        ctx.upcomingMeetings.length > 0
          ? `جلسات پیش‌روی شما (${ctx.upcomingMeetings.length} مورد):\n` +
            ctx.upcomingMeetings
              .slice(0, 5)
              .map((m) => `• ${m.title} (${m.startsAt.slice(0, 10)})`)
              .join("\n")
          : "جلسه پیش‌رویی در تقویم شما ثبت نشده است.",
      proposedActions: [
        {
          id: "act-1",
          type: "navigate",
          label: "باز کردن تقویم انجمن",
          path: "/calendar",
        },
      ],
      errorDetail,
    };
  }

  return {
    source: "fallback",
    model: "bitok-offline-assistant-v1",
    answer:
      `خلاصه وضعیت فعلی شما (${ctx.todayJalali}):\n` +
      `• دایره‌های قابل مشاهده: ${ctx.circles.length}\n` +
      `• تسک‌های فعال شما: ${myActive.length} (از مجموع ${myTasks.length} تسک محول‌شده)\n` +
      `• درخواست‌های باز: ${ctx.pendingRequests.length}\n` +
      `• جلسات پیش‌رو: ${ctx.upcomingMeetings.length}` +
      (myActive.length > 0
        ? `\n\nتسک‌های جاری:\n${myActive
            .slice(0, 4)
            .map((t) => `• ${t.title} (${t.eventTitle})`)
            .join("\n")}`
        : ""),
    proposedActions: [],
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
  const prompt = formatAssistantPrompt(
    input.context,
    input.message,
    input.history
  );

  const res = await runStructuredObject({
    tier: "decomposer",
    schema: AskAiOutputSchema,
    system: ASK_AI_SYSTEM_PROMPT,
    prompt,
    temperature: 0.25,
    override: input.configOverride,
    _modelOverride: input._modelOverride,
  });

  if (!res.ok) {
    return buildOfflineAskFallback(input.context, input.message, res.errorDetail);
  }

  const { actions, warnings } = groundProposedActions(
    res.data.proposedActions ?? [],
    input.context
  );

  return {
    source: res.source,
    model: res.model,
    answer: res.data.answer,
    proposedActions: actions,
    usage: res.usage,
    ...(warnings.length > 0 ? { warnings } : {}),
  };
}
