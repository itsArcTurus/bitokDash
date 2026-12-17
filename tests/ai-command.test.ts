import { describe, it, expect, afterEach, vi } from "vitest";
import { APICallError } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import {
  heuristicCommandParse,
  routeAiCommand,
} from "@/lib/ai/command-router";
import type { GroundedBit } from "@/lib/ai/types";

function makeUsage(inputTotal = 95, outputTotal = 40) {
  return {
    inputTokens: {
      total: inputTotal,
      noCache: inputTotal,
      cacheRead: 0,
      cacheWrite: 0,
    },
    outputTokens: {
      total: outputTotal,
      text: outputTotal,
      reasoning: 0,
    },
  };
}

const SAMPLE_BITS: GroundedBit[] = [
  {
    id: "bit-zero",
    name: "ZeroBit",
    description: "توسعه وب، سایت، زیرساخت فنی و فرم ثبت‌نام آنلاین",
  },
  {
    id: "bit-media",
    name: "BitMedia",
    description: "طراحی پوستر، کاور، تیزر و محتوای بصری و رسانه‌ای",
  },
  {
    id: "bit-road",
    name: "BitRoad",
    description: "برگزاری کارگاه‌های آموزشی و سرفصل‌های علمی",
  },
];

const SAMPLE_MEMBERS = [
  { id: "user-ali", fullName: "علی رضایی" },
  { id: "user-sara", fullName: "سارا محمدی" },
];

const SAMPLE_TAGS = [
  { id: "tag-fall", name: "رویداد پاییزه" },
  { id: "tag-intro", name: "معارفه ورودی‌ها" },
];

describe("AI Command Router", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
    vi.resetModules();
    vi.doUnmock("@/lib/api-helpers");
    vi.doUnmock("@/db");
    vi.doUnmock("@/lib/ai/command-router");
  });

  it("routes single action query to create_task, passes bit descriptions, and grounds bitId to BitMedia without hallucinating assigneeId", async () => {
    let capturedPromptText = "";
    const mockModel = new MockLanguageModelV4({
      provider: "google.generative-ai",
      modelId: "gemini-2.5-flash-lite",
      doGenerate: async (options) => {
        capturedPromptText = JSON.stringify(options.prompt);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({
                intent: "create_task",
                summary: "ساخت تسک طراحی پوستر معارفه برای BitMedia",
                data: {
                  title: "طراحی پوستر معارفه",
                  bitName: "BitMedia",
                  assigneeName: null,
                  tagName: "معارفه ورودی‌ها",
                  priority: "normal",
                  missingFields: [],
                },
              }),
            },
          ],
          finishReason: { unified: "stop", raw: "stop" },
          usage: makeUsage(110, 42),
          warnings: [],
        };
      },
    });

    const result = await routeAiCommand({
      query: "طراحی پوستر معارفه",
      bits: SAMPLE_BITS,
      members: SAMPLE_MEMBERS,
      tags: SAMPLE_TAGS,
      configOverride: { provider: "gemini", apiKey: "test-key" },
      _modelOverride: mockModel,
    });

    expect(capturedPromptText).toContain("طراحی پوستر، کاور");
    expect(result.intent).toBe("create_task");
    expect(result.confidence).toBe("llm");
    expect(result.usage).toEqual({
      inputTokens: 110,
      outputTokens: 42,
      totalTokens: 152,
    });
    expect(result.data.title).toBe("طراحی پوستر معارفه");
    expect(result.data.bitId).toBe("bit-media");
    expect(result.data.bitName).toBe("BitMedia");
    expect(result.data.assigneeId).toBeNull();
    expect(result.data.assigneeName).toBeNull();
    expect(result.data.tagId).toBe("tag-intro");
    expect(result.data.tagName).toBe("معارفه ورودی‌ها");
  });

  it("routes multi-step event query to create_project with confidence llm and usage", async () => {
    const mockModel = new MockLanguageModelV4({
      provider: "google.generative-ai",
      modelId: "gemini-2.5-flash-lite",
      doGenerate: async () => ({
        content: [
          {
            type: "text",
            text: JSON.stringify({
              intent: "create_project",
              summary: "برنامه‌ریزی رویداد چندمرحله‌ای مسابقه برنامه‌نویسی پاییزه",
              data: {
                goal: "برگزاری مسابقه برنامه‌نویسی پاییزه",
                bitName: "ZeroBit",
                tagName: "رویداد پاییزه",
                missingFields: [],
              },
            }),
          },
        ],
        finishReason: { unified: "stop", raw: "stop" },
        usage: makeUsage(140, 55),
        warnings: [],
      }),
    });

    const result = await routeAiCommand({
      query: "برگزاری مسابقه برنامه‌نویسی پاییزه",
      bits: SAMPLE_BITS,
      members: SAMPLE_MEMBERS,
      tags: SAMPLE_TAGS,
      configOverride: { provider: "gemini", apiKey: "test-key" },
      _modelOverride: mockModel,
    });

    expect(result.intent).toBe("create_project");
    expect(result.confidence).toBe("llm");
    expect(result.usage).toEqual({
      inputTokens: 140,
      outputTokens: 55,
      totalTokens: 195,
    });
    expect(result.data.goal).toBe("برگزاری مسابقه برنامه‌نویسی پاییزه");
    expect(result.data.bitId).toBe("bit-zero");
    expect(result.data.bitName).toBe("ZeroBit");
    expect(result.data.tagId).toBe("tag-fall");
    expect(result.data.tagName).toBe("رویداد پاییزه");
  });

  it("falls back cleanly to heuristicCommandParse when API key is missing", async () => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.AI_API_KEY;
    delete process.env.AI_BASE_URL;

    const result = await routeAiCommand({
      query: "طراحی پوستر فوری برای BitMedia توسط علي رضايي",
      bits: SAMPLE_BITS,
      members: SAMPLE_MEMBERS,
      tags: SAMPLE_TAGS,
    });

    expect(result.confidence).toBe("heuristic");
    expect(result.intent).toBe("create_task");
    expect(result.data.priority).toBe("high");
    expect(result.data.bitId).toBe("bit-media");
    expect(result.data.bitName).toBe("BitMedia");
    expect(result.data.assigneeId).toBe("user-ali");
    expect(result.data.assigneeName).toBe("علی رضایی");
  });

  it("falls back cleanly to heuristicCommandParse when upstream model throws an error", async () => {
    const failingModel = new MockLanguageModelV4({
      provider: "google.generative-ai",
      modelId: "gemini-2.5-flash-lite",
      doGenerate: async () => {
        throw new APICallError({
          message: "Upstream rate limit",
          url: "https://generativelanguage.googleapis.com",
          requestBodyValues: {},
          statusCode: 401,
          isRetryable: false,
          responseBody: JSON.stringify({
            error: { message: "API key not valid", status: "UNAUTHENTICATED" },
          }),
        });
      },
    });

    const result = await routeAiCommand({
      query: "برگزاری مسابقه برنامه‌نویسی پاییزه",
      bits: SAMPLE_BITS,
      members: SAMPLE_MEMBERS,
      tags: SAMPLE_TAGS,
      configOverride: { provider: "gemini", apiKey: "test-key" },
      _modelOverride: failingModel,
    });

    expect(result.confidence).toBe("heuristic");
    expect(result.intent).toBe("create_project");
    expect(result.data.goal).toBe("برگزاری مسابقه برنامه‌نویسی پاییزه");
  });

  it("nullifies unknown bitName, assigneeName, and tagName returned by LLM without inventing names or IDs", async () => {
    const mockModel = new MockLanguageModelV4({
      provider: "google.generative-ai",
      modelId: "gemini-2.5-flash-lite",
      doGenerate: async () => ({
        content: [
          {
            type: "text",
            text: JSON.stringify({
              intent: "create_task",
              summary: "ساخت تسک",
              data: {
                title: "پیگیری چاپ بنر",
                bitName: "بیت ناموجود",
                assigneeName: "شخص جعلی",
                tagName: "تگ ساختگی",
                priority: "high",
                missingFields: [],
              },
            }),
          },
        ],
        finishReason: { unified: "stop", raw: "stop" },
        usage: makeUsage(90, 35),
        warnings: [],
      }),
    });

    const result = await routeAiCommand({
      query: "پیگیری چاپ بنر فوری",
      bits: SAMPLE_BITS,
      members: SAMPLE_MEMBERS,
      tags: SAMPLE_TAGS,
      configOverride: { provider: "gemini", apiKey: "test-key" },
      _modelOverride: mockModel,
    });

    expect(result.confidence).toBe("llm");
    expect(result.data.bitId).toBeNull();
    expect(result.data.bitName).toBeNull();
    expect(result.data.assigneeId).toBeNull();
    expect(result.data.assigneeName).toBeNull();
    expect(result.data.tagId).toBeNull();
    expect(result.data.tagName).toBeNull();
    expect(result.data.priority).toBe("high");
  });

  it("grounds Arabic kaf/yeh/ZWNJ variants in LLM bitName, assigneeName, and tagName via Persian normalization", async () => {
    const mockModel = new MockLanguageModelV4({
      provider: "google.generative-ai",
      modelId: "gemini-2.5-flash-lite",
      doGenerate: async () => ({
        content: [
          {
            type: "text",
            text: JSON.stringify({
              intent: "create_task",
              summary: "ساخت تسک",
              data: {
                title: "به‌روزرسانی صفحه رویداد",
                bitName: "zerobit",
                assigneeName: "علي رضايي",
                tagName: "رویداد پاییزه",
                priority: "normal",
                missingFields: [],
              },
            }),
          },
        ],
        finishReason: { unified: "stop", raw: "stop" },
        usage: makeUsage(95, 38),
        warnings: [],
      }),
    });

    const result = await routeAiCommand({
      query: "به‌روزرسانی صفحه رویداد پاییزه",
      bits: SAMPLE_BITS,
      members: SAMPLE_MEMBERS,
      tags: SAMPLE_TAGS,
      configOverride: { provider: "gemini", apiKey: "test-key" },
      _modelOverride: mockModel,
    });

    expect(result.data.bitId).toBe("bit-zero");
    expect(result.data.bitName).toBe("ZeroBit");
    expect(result.data.assigneeId).toBe("user-ali");
    expect(result.data.assigneeName).toBe("علی رضایی");
    expect(result.data.tagId).toBe("tag-fall");
    expect(result.data.tagName).toBe("رویداد پاییزه");
  });

  it("heuristicCommandParse handles meetings, navigation, and tag matching offline", () => {
    const meeting = heuristicCommandParse(
      "جلسه هماهنگی رویداد پاییزه فردا ساعت 14:30",
      SAMPLE_BITS,
      SAMPLE_MEMBERS,
      SAMPLE_TAGS
    );
    expect(meeting.intent).toBe("create_meeting");
    expect(meeting.confidence).toBe("heuristic");
    expect(meeting.data.tagId).toBe("tag-fall");
    expect(meeting.data.missingFields).toEqual([]);

    const nav = heuristicCommandParse(
      "رفتن به گزارش‌ها",
      SAMPLE_BITS,
      SAMPLE_MEMBERS,
      SAMPLE_TAGS
    );
    expect(nav.intent).toBe("navigate");
    expect(nav.data.path).toBe("/reports");

    const arabicWorkshop = heuristicCommandParse(
      "برگزاري كارگاه گيت",
      SAMPLE_BITS,
      SAMPLE_MEMBERS,
      SAMPLE_TAGS
    );
    expect(arabicWorkshop.intent).toBe("create_project");

    const arabicUrgentTask = heuristicCommandParse(
      "ارسال فايل فوري برای ZeroBit",
      SAMPLE_BITS,
      SAMPLE_MEMBERS,
      SAMPLE_TAGS
    );
    expect(arabicUrgentTask.intent).toBe("create_task");
    expect(arabicUrgentTask.data.priority).toBe("high");
    expect(arabicUrgentTask.data.bitId).toBe("bit-zero");

    const arabicMeeting = heuristicCommandParse(
      "ميتينگ هماهنگي يكشنبه ساعت ۱۴:۳۰",
      SAMPLE_BITS,
      SAMPLE_MEMBERS,
      SAMPLE_TAGS
    );
    expect(arabicMeeting.intent).toBe("create_meeting");
    expect(arabicMeeting.data.missingFields).toEqual([]);

    const arabicNav = heuristicCommandParse(
      "رفتن به تنظيمات",
      SAMPLE_BITS,
      SAMPLE_MEMBERS,
      SAMPLE_TAGS
    );
    expect(arabicNav.intent).toBe("navigate");
    expect(arabicNav.data.path).toBe("/settings");
  });

  it("POST /api/ai/command scopes DB queries to associationId and delegates to routeAiCommand", async () => {
    const routeAiCommandMock = vi.fn().mockResolvedValue({
      intent: "create_task",
      confidence: "llm",
      summary: "ساخت تسک",
      data: {
        title: "طراحی پوستر معارفه",
        bitId: "bit-media",
        bitName: "BitMedia",
        assigneeId: null,
        assigneeName: null,
        tagId: null,
        tagName: null,
        priority: "normal",
        missingFields: [],
      },
    });

    let selectIdx = 0;
    const dbSelectMock = vi.fn(() => {
      selectIdx++;
      const current = selectIdx;
      const chain = {
        from: vi.fn().mockReturnThis(),
        innerJoin: vi.fn().mockReturnThis(),
        where: vi.fn().mockImplementation(() => {
          if (current === 1) {
            return Promise.resolve([
              {
                id: "bit-media",
                name: "BitMedia",
                description: "طراحی پوستر و محتوای بصری",
              },
            ]);
          }
          if (current === 2) {
            return Promise.resolve([
              { id: "user-ali", fullName: "علی رضایی" },
            ]);
          }
          if (current === 3) {
            return Promise.resolve([{ id: "tag-1", name: "معارفه" }]);
          }
          return Promise.resolve([
            {
              associationId: "assoc-1",
              provider: "gemini",
              apiKey: "saved-key",
              baseUrl: "",
              model: "gemini-2.5-flash-lite",
            },
          ]);
        }),
      };
      return chain;
    });

    vi.doMock("@/lib/api-helpers", () => ({
      getAuthedContextWithPerms: vi.fn().mockResolvedValue({
        user: { id: "user-ali" },
        association: { id: "assoc-1", name: "انجمن تست", description: "" },
        activeTerm: { id: "term-1", isActive: true },
      }),
      jsonOk: (data: unknown, status = 200) =>
        new Response(JSON.stringify(data), {
          status,
          headers: { "Content-Type": "application/json" },
        }),
      jsonErr: (error: string, status = 400) =>
        new Response(JSON.stringify({ error }), {
          status,
          headers: { "Content-Type": "application/json" },
        }),
    }));

    vi.doMock("@/db", () => ({
      db: {
        select: dbSelectMock,
      },
    }));

    vi.doMock("@/lib/ai/command-router", () => ({
      routeAiCommand: routeAiCommandMock,
    }));

    const { POST } = await import("@/app/api/ai/command/route");
    const req = new Request("http://localhost/api/ai/command", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: "طراحی پوستر معارفه" }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(dbSelectMock).toHaveBeenCalledTimes(4);
    expect(routeAiCommandMock).toHaveBeenCalledWith({
      query: "طراحی پوستر معارفه",
      bits: [
        {
          id: "bit-media",
          name: "BitMedia",
          description: "طراحی پوستر و محتوای بصری",
        },
      ],
      members: [{ id: "user-ali", fullName: "علی رضایی" }],
      tags: [{ id: "tag-1", name: "معارفه" }],
      configOverride: {
        provider: "gemini",
        apiKey: "saved-key",
        baseUrl: "",
        model: "gemini-2.5-flash-lite",
      },
    });
  });
});
