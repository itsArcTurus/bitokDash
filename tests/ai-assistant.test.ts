import { afterEach, describe, expect, it, vi } from "vitest";
import { MockLanguageModelV4 } from "ai/test";
import {
  AskAiOutputSchema,
  askBitokAssistant,
  classifyAskIntent,
  formatAssistantPrompt,
  groundProposedActions,
  sanitizeNavigatePath,
} from "@/lib/ai/assistant";
import { heuristicCommandParse } from "@/lib/ai/command-router";
import type { AskAiContext } from "@/lib/ai/types";

const SAMPLE_CONTEXT: AskAiContext = {
  userId: "mentor-1",
  userFullName: "امیر منتور",
  isSecretary: false,
  todayIso: "2026-12-19",
  todayJalali: "۲۸ آذر ۱۴۰۵",
  focusedCircleId: "ev-1",
  focusedTaskId: "task-1",
  circles: [
    {
      id: "ev-1",
      title: "مراسم معارفه",
      kind: "event",
      status: "active",
      ownerName: "سارا کوردینیتور",
      canManage: false,
    },
  ],
  tasks: [
    {
      id: "task-1",
      title: "آماده‌سازی بسته خوش‌آمدگویی",
      description: "طراحی و بسته‌بندی پک نوورودها",
      status: "in_progress",
      eventId: "ev-1",
      eventTitle: "مراسم معارفه",
      roleId: "role-1",
      assigneeId: "member-1",
      assigneeName: "علی رضایی",
      dueAt: null,
      canManage: true, // Mentor of role-1
      canComplete: true,
    },
    {
      id: "task-2",
      title: "رزرو سالن اصلی",
      description: "هماهنگی با معاونت فرهنگی",
      status: "in_progress",
      eventId: "ev-1",
      eventTitle: "مراسم معارفه",
      roleId: null,
      assigneeId: "coord-1",
      assigneeName: "سارا کوردینیتور",
      dueAt: null,
      canManage: false,
      canComplete: false,
    },
  ],
  membersByCircle: {
    "ev-1": [
      { id: "member-1", fullName: "علی رضایی" },
      { id: "member-2", fullName: "زهرا شریفی" },
    ],
  },
  pendingRequests: [
    {
      id: "req-1",
      taskId: "task-1",
      taskTitle: "آماده‌سازی بسته خوش‌آمدگویی",
      kind: "pause",
      reason: "تداخل امتحانات",
      requesterName: "علی رضایی",
      reviewerId: "mentor-1",
    },
  ],
  upcomingMeetings: [
    {
      id: "meet-1",
      title: "جلسه هماهنگی معارفه",
      startsAt: "2026-12-20T14:00:00.000Z",
      location: "اتاق انجمن",
      circleTitle: "مراسم معارفه",
    },
  ],
};

function makeAssistantMock(payload: unknown) {
  return new MockLanguageModelV4({
    doGenerate: async () => ({
      content: [{ type: "text", text: JSON.stringify(payload) }],
      finishReason: { unified: "stop", raw: "stop" },
      usage: {
        inputTokens: { total: 100, noCache: 100, cacheRead: 0, cacheWrite: 0 },
        outputTokens: { total: 50, text: 50, reasoning: 0 },
      },
      warnings: [],
    }),
  });
}

describe("Ask Bitok AI Assistant", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it("answers questions and proposes grounded create_subtasks for a Mentor without auto-applying", async () => {
    const model = makeAssistantMock({
      answer: "برای تسک «آماده‌سازی بسته خوش‌آمدگویی» دو زیرتسک پیشنهاد کردم. در صورت تایید اعمال می‌شوند.",
      proposedActions: [
        {
          type: "create_subtasks",
          label: "ایجاد ۲ زیرتسک برای بسته خوش‌آمدگویی",
          taskId: "task-1",
          eventId: null,
          roleId: null,
          requestId: null,
          assigneeId: null,
          kind: null,
          decision: null,
          reason: null,
          path: null,
          items: [
            { title: "بررسی قیمت اقلام", description: "استعلام قیمت", assigneeId: "member-1" },
            { title: "طراحی بسته‌بندی", description: "آماده‌سازی طرح", assigneeId: "member-2" },
          ],
        },
        {
          type: "navigate",
          label: "باز کردن صفحه تسک",
          taskId: null,
          eventId: null,
          roleId: null,
          requestId: null,
          assigneeId: null,
          kind: null,
          decision: null,
          reason: null,
          path: "/events/ev-1?task=task-1",
          items: null,
        },
      ],
    });

    const result = await askBitokAssistant({
      context: SAMPLE_CONTEXT,
      message: "این تسک رو به زیرتسک‌های ساده‌تر بشکن",
      configOverride: { provider: "gemini", apiKey: "test-key" },
      _modelOverride: model,
    });

    expect(result.source).toBe("gemini");
    expect(result.proposedActions).toHaveLength(2);
    const act = result.proposedActions[0];
    expect(act.type).toBe("create_subtasks");
    if (act.type === "create_subtasks") {
      expect(act.taskId).toBe("task-1");
      expect(act.subtasks).toHaveLength(2);
      expect(act.subtasks[0].assigneeName).toBe("علی رضایی");
      expect(act.subtasks[1].assigneeName).toBe("زهرا شریفی");
    }
    expect(result.proposedActions[1].type).toBe("navigate");
  });

  it("validates resume_task, resolve_request, duplicate subtasks, and route allowlist", () => {
    const pausedCtx: AskAiContext = {
      ...SAMPLE_CONTEXT,
      tasks: [
        ...SAMPLE_CONTEXT.tasks,
        {
          id: "task-paused",
          title: "تست متوقف‌شده",
          description: "",
          status: "paused",
          eventId: "ev-1",
          eventTitle: "مراسم معارفه",
          roleId: "role-1",
          assigneeId: "member-1",
          assigneeName: "علی رضایی",
          dueAt: null,
          canManage: true,
          canComplete: true,
          canResume: true,
        },
      ],
    };

    const { actions, warnings } = groundProposedActions(
      [
        {
          type: "resume_task",
          label: "ازسرگیری تسک متوقف",
          taskId: "task-paused",
        },
        {
          type: "resolve_request",
          label: "تایید درخواست وقفه",
          requestId: "req-1",
          decision: "approved",
          reason: "موافقت منتور",
        },
        {
          type: "create_subtasks",
          label: "شکستن با آیتم تکراری",
          taskId: "task-1",
          items: [
            { title: "رزرو سالن اصلی", description: "", assigneeId: null },
            { title: "چاپ برچسب نام", description: "", assigneeId: "member-1" },
          ],
        },
        {
          type: "navigate",
          label: "لینک خارجی مخرب",
          path: "//evil.com",
        },
      ],
      pausedCtx
    );

    expect(warnings.some((w) => w.includes("تکراری"))).toBe(true);
    expect(actions.map((a) => a.type)).toEqual([
      "resume_task",
      "resolve_request",
      "create_subtasks",
    ]);
    expect(sanitizeNavigatePath("/requests")).toBe("/");
    expect(sanitizeNavigatePath("/calendar")).toBe("/meetings");
    expect(sanitizeNavigatePath("/events/ev-1?task=task-1")).toBe("/events/ev-1?task=task-1");
    expect(sanitizeNavigatePath("https://evil.com")).toBeNull();
  });

  it("budgets prompt context by intent and uses compact Gemini-safe schema", () => {
    const policyClassify = classifyAskIntent("قوانین سطح دایره‌ها و BitMedia چطوره؟", {
      ...SAMPLE_CONTEXT,
      focusedTaskId: undefined,
      focusedCircleId: undefined,
    });
    expect(policyClassify).toEqual({ intent: "policy", tier: "router" });

    const policyPrompt = formatAssistantPrompt(
      { ...SAMPLE_CONTEXT, focusedTaskId: undefined, focusedCircleId: undefined },
      "قوانین بیتوک چیه؟",
      undefined,
      "policy"
    );
    expect(policyPrompt).toContain("صرفه‌جویی توکن");
    expect(policyPrompt).not.toContain("رزرو سالن اصلی");

    // Ensure AskAiOutputSchema parses clean minimal payload without string length errors
    const parsed = AskAiOutputSchema.safeParse({
      answer: "پاسخ کوتاه",
      proposedActions: [],
    });
    expect(parsed.success).toBe(true);
  });

  it("scrubs unauthorized or hallucinated task/assignee IDs from proposedActions", () => {
    const { actions, warnings } = groundProposedActions(
      [
        {
          type: "create_subtasks",
          label: "شکستن تسک غیرمجاز",
          taskId: "task-2", // canManage: false
          subtasks: [{ title: "کار غیرمجاز", description: "", assigneeId: null }],
        },
        {
          type: "assign_task",
          label: "واگذاری با شناسه جعلی",
          taskId: "task-1",
          assigneeId: "fake-user-999",
        },
      ],
      SAMPLE_CONTEXT
    );

    expect(warnings.length).toBeGreaterThanOrEqual(1);
    expect(actions).toHaveLength(1);
    expect(actions[0].type).toBe("assign_task");
    if (actions[0].type === "assign_task") {
      expect(actions[0].assigneeId).toBeNull();
    }
  });

  it("provides useful offline fallback answers and subtask proposals when no API key is configured", async () => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.AI_API_KEY;

    const statusRes = await askBitokAssistant({
      context: SAMPLE_CONTEXT,
      message: "وضعیت کلی من چیه؟",
    });
    expect(statusRes.source).toBe("fallback");
    expect(statusRes.answer).toContain("درخواست‌های باز: 1");

    const breakRes = await askBitokAssistant({
      context: SAMPLE_CONTEXT,
      message: "این تسک رو بشکن",
    });
    expect(breakRes.source).toBe("fallback");
    expect(breakRes.proposedActions[0]?.type).toBe("create_subtasks");
  });

  it("routes questions and task-breakdown phrases in command-router to ask_ai and decompose_task", () => {
    const q = heuristicCommandParse("وضعیت تسک‌های من چیه؟", [], [], []);
    expect(q.intent).toBe("ask_ai");

    const d = heuristicCommandParse("این تسک رو به زیرتسک بشکن", [], [], []);
    expect(d.intent).toBe("decompose_task");
  });
});
