import { describe, it, expect, vi, afterEach } from "vitest";
import { APICallError } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { decomposeGoalToTasks } from "@/lib/ai-decomposer";
import { compactContextData } from "@/lib/ai/context-builder";
import { resolveEffectivePermissions } from "@/lib/permissions";

function makeUsage(inputTotal = 120, outputTotal = 45) {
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

describe("AI Goal-to-Tasks Decomposer", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
    vi.resetModules();
    vi.doUnmock("@/lib/api-helpers");
    vi.doUnmock("@/db");
    vi.doUnmock("@/lib/ai/context-builder");
    vi.doUnmock("@/lib/ai/decomposer");
  });

  it("returns structured Persian fallback tasks when no API key is configured", async () => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.AI_API_KEY;
    delete process.env.AI_BASE_URL;

    const result = await decomposeGoalToTasks({
      goal: "برگزاری مسابقه برنامه‌نویسی پاییزه و اطلاع‌رسانی در دانشکده",
      bitName: "BitChallenge",
      eventTagName: "مسابقه بیت‌چلنج",
    });

    expect(result.source).toBe("fallback");
    expect(result.tasks.length).toBeGreaterThanOrEqual(4);
    expect(result.tasks.some((t) => Boolean(t.dependsOnTempId))).toBe(true);
    for (const task of result.tasks) {
      expect(task.title.length).toBeGreaterThan(3);
      expect(["low", "normal", "high"]).toContain(task.priority);
      expect(task.subtasks.length).toBeGreaterThan(0);
      expect(task.suggestedBitId).toBeTruthy();
      expect(task.suggestedAssigneeId).toBeNull();
      expect(task.collaborationMode).toBe("internal");
    }
  });

  it("falls back gracefully when external AI endpoint fails or returns invalid JSON", async () => {
    process.env.AI_PROVIDER = "gemini";
    process.env.GEMINI_API_KEY = "fake-key";

    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("not-valid-json{{{", { status: 200 })
    );

    const result = await decomposeGoalToTasks({
      goal: "راه‌اندازی پورتال جدید انجمن",
      bitName: "ZeroBit",
    });

    expect(result.source).toBe("fallback");
    expect(result.tasks.length).toBeGreaterThanOrEqual(4);
  });

  it("parses valid Gemini JSON response and strips cyclic dependencies", async () => {
    process.env.AI_PROVIDER = "gemini";
    process.env.GEMINI_API_KEY = "fake-key";

    const mockPayload = {
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify({
                  summary: "برنامه اجرایی ۳ مرحله‌ای برای کارگاه",
                  tasks: [
                    {
                      tempId: "t1",
                      title: "هماهنگی مدرس و سرفصل کارگاه",
                      description: "تعیین سرفصل‌ها و زمان‌بندی دقیق",
                      priority: "high",
                      relativeDaysFromNow: 3,
                      dependsOnTempId: "t2", // cyclic/forward dependency -> must be stripped
                      subtasks: ["تماس با مدرس", "تایید سرفصل"],
                    },
                    {
                      tempId: "t2",
                      title: "انتشار فرم ثبت‌نام و پوستر",
                      description: "آماده‌سازی لینک ثبت‌نام پس از تایید سرفصل",
                      priority: "normal",
                      relativeDaysFromNow: 6,
                      dependsOnTempId: "t1",
                      subtasks: ["ساخت فرم"],
                    },
                  ],
                }),
              },
            ],
          },
          finishReason: "STOP",
        },
      ],
    };

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify(mockPayload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const result = await decomposeGoalToTasks({
      goal: "برگزاری کارگاه داکر",
      bitName: "BitRoad",
    });

    expect(result.source).toBe("gemini");
    expect(result.tasks).toHaveLength(2);
    expect(result.tasks[0].dependsOnTempId).toBeNull();
    expect(result.tasks[1].dependsOnTempId).toBe("t1");
  });

  it("uses Secretary-configured configOverride even when env keys are unset", async () => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.AI_API_KEY;

    const mockPayload = {
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify({
                  summary: "برنامه با کلید دبیر انجمن",
                  tasks: [
                    {
                      tempId: "t1",
                      title: "برنامه‌ریزی رویداد",
                      description: "تعیین تیم اجرا",
                      priority: "high",
                      relativeDaysFromNow: 2,
                      dependsOnTempId: null,
                      subtasks: ["جلسه اول"],
                    },
                    {
                      tempId: "t2",
                      title: "انتشار فراخوان",
                      description: "اطلاع‌رسانی عمومی",
                      priority: "normal",
                      relativeDaysFromNow: 4,
                      dependsOnTempId: "t1",
                      subtasks: ["پوستر"],
                    },
                  ],
                }),
              },
            ],
          },
          finishReason: "STOP",
        },
      ],
    };

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify(mockPayload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const result = await decomposeGoalToTasks({
      goal: "برگزاری هکاتون پاییز",
      bitName: "BitChallenge",
      configOverride: {
        provider: "gemini",
        apiKey: "secretary-secret-key",
        model: "gemini-2.5-flash",
      },
    });

    expect(result.source).toBe("gemini");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [reqUrl, reqInit] = fetchSpy.mock.calls[0];
    expect(String(reqUrl)).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent"
    );
    const headers = new Headers(reqInit?.headers);
    expect(headers.get("x-goog-api-key")).toBe("secretary-secret-key");
  });

  it("ignores Gemini thought parts and parses the final JSON part", async () => {
    delete process.env.GEMINI_API_KEY;
    const mockPayload = {
      candidates: [
        {
          content: {
            parts: [
              { thought: true, text: "Let me plan the Persian tasks first..." },
              {
                text: JSON.stringify({
                  summary: "برنامه اجرایی با مدل دارای thinking",
                  tasks: [
                    {
                      tempId: "t1",
                      title: "آماده‌سازی زیرساخت جلسه",
                      description: "رزرو سالن و تجهیزات",
                      priority: "high",
                      relativeDaysFromNow: 2,
                      dependsOnTempId: null,
                      subtasks: ["هماهنگی سالن"],
                    },
                  ],
                }),
              },
            ],
          },
          finishReason: "STOP",
        },
      ],
    };

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify(mockPayload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const result = await decomposeGoalToTasks({
      goal: "برگزاری نشست فنی",
      bitName: "BitTalk",
      configOverride: { provider: "gemini", apiKey: "test-key" },
    });

    expect(result.source).toBe("gemini");
    expect(result.tasks).toHaveLength(1);
    expect(result.tasks[0].title).toBe("آماده‌سازی زیرساخت جلسه");
  });

  it("reports HTTP error details when Gemini rejects the API key", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: {
            code: 400,
            message: "API key not valid. Please pass a valid API key.",
            status: "INVALID_ARGUMENT",
          },
        }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      )
    );

    const result = await decomposeGoalToTasks({
      goal: "برگزاری کارگاه گیت",
      bitName: "BitRoad",
      configOverride: { provider: "gemini", apiKey: "bad-key" },
    });

    expect(result.source).toBe("fallback");
    expect(result.errorDetail).toContain("HTTP 400");
    expect(result.errorDetail).toContain("API key not valid");
  });

  it("does not trigger a repair call when primary output passes validation and propagates usage", async () => {
    let callCount = 0;
    const mockModel = new MockLanguageModelV4({
      provider: "google.generative-ai",
      modelId: "gemini-2.5-flash",
      doGenerate: async () => {
        callCount++;
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({
                summary: "برنامه معتبر در ۲ گام",
                tasks: [
                  {
                    tempId: "t1",
                    title: "هماهنگی سرفصل کارگاه لینوکس",
                    description: "تعیین سرفصل‌ها",
                    suggestedBitName: "BitRoad",
                    suggestedAssigneeName: "علی رضایی",
                    collaborationMode: "internal",
                    priority: "high",
                    relativeDaysFromNow: 2,
                    dependsOnTempId: null,
                    subtasks: ["تایید سرفصل"],
                  },
                  {
                    tempId: "t2",
                    title: "ثبت‌نام شرکت‌کنندگان کارگاه",
                    description: "انتشار فرم ثبت‌نام",
                    suggestedBitName: "BitRoad",
                    suggestedAssigneeName: "علی رضایی",
                    collaborationMode: "internal",
                    priority: "normal",
                    relativeDaysFromNow: 4,
                    dependsOnTempId: "t1",
                    subtasks: ["ساخت فرم"],
                  },
                ],
              }),
            },
          ],
          finishReason: { unified: "stop", raw: "stop" },
          usage: makeUsage(210, 85),
          warnings: [],
        };
      },
    });

    const result = await decomposeGoalToTasks({
      goal: "برگزاری کارگاه لینوکس",
      bitName: "BitRoad",
      existingMembers: ["علی رضایی"],
      configOverride: { provider: "gemini", apiKey: "test-key" },
      _modelOverride: mockModel,
    });

    expect(callCount).toBe(1);
    expect(result.repaired).toBe(false);
    expect(result.usage).toEqual({
      inputTokens: 210,
      outputTokens: 85,
      totalTokens: 295,
    });
    expect(result.tasks).toHaveLength(2);
    expect(result.tasks[0].suggestedAssigneeId).toBe("member-1");
  });

  it("triggers exactly 1 repair call when primary output has critical violations and aggregates token usage", async () => {
    let callCount = 0;
    const mockModel = new MockLanguageModelV4({
      provider: "google.generative-ai",
      modelId: "gemini-2.5-flash",
      doGenerate: async () => {
        callCount++;
        if (callCount === 1) {
          // 2 tasks that duplicate existingTaskTitles -> criticalViolation (duplicateCount >= 2, surviving === 0)
          return {
            content: [
              {
                type: "text",
                text: JSON.stringify({
                  summary: "خروجی اولیه تکراری",
                  tasks: [
                    {
                      tempId: "t1",
                      title: "طراحی پوستر همایش پاییزه",
                      description: "تکراری ۱",
                      suggestedBitName: "BitMedia",
                      priority: "high",
                      relativeDaysFromNow: 2,
                      dependsOnTempId: null,
                      subtasks: ["پوستر"],
                    },
                    {
                      tempId: "t2",
                      title: "رزرو سالن همایش پاییزه",
                      description: "تکراری ۲",
                      suggestedBitName: "ZeroBit",
                      priority: "normal",
                      relativeDaysFromNow: 4,
                      dependsOnTempId: "t1",
                      subtasks: ["رزرو"],
                    },
                  ],
                }),
              },
            ],
            finishReason: { unified: "stop", raw: "stop" },
            usage: makeUsage(300, 100),
            warnings: [],
          };
        }

        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({
                summary: "برنامه اصلاح‌شده بدون تکرار",
                tasks: [
                  {
                    tempId: "t1",
                    title: "هماهنگی تجهیزات صدا و تصویر روز همایش",
                    description: "آماده‌سازی میکروفون و پروژکتور",
                    suggestedBitName: "ZeroBit",
                    suggestedAssigneeName: null,
                    collaborationMode: "internal",
                    priority: "high",
                    relativeDaysFromNow: 3,
                    dependsOnTempId: null,
                    subtasks: ["تست تجهیزات"],
                  },
                ],
              }),
            },
          ],
          finishReason: { unified: "stop", raw: "stop" },
          usage: makeUsage(150, 60),
          warnings: [],
        };
      },
    });

    const result = await decomposeGoalToTasks({
      goal: "تکمیل تدارکات همایش پاییزه",
      bitName: "ZeroBit",
      existingTaskTitles: ["طراحی پوستر همایش پاییزه", "رزرو سالن همایش پاییزه"],
      configOverride: { provider: "gemini", apiKey: "test-key" },
      _modelOverride: mockModel,
    });

    expect(callCount).toBe(2);
    expect(result.source).toBe("gemini");
    expect(result.repaired).toBe(true);
    expect(result.tasks).toHaveLength(1);
    expect(result.tasks[0].title).toBe("هماهنگی تجهیزات صدا و تصویر روز همایش");
    expect(result.usage).toEqual({
      inputTokens: 450,
      outputTokens: 160,
      totalTokens: 610,
    });
  });

  it("degrades gracefully without throwing when repair call fails (cleaned tasks if surviving > 0, else fallback)", async () => {
    // Case A: primary has 1 surviving task + 2 duplicates (needsRepair = true), repair fails -> returns 1 cleaned surviving task
    let callA = 0;
    const modelPartialFail = new MockLanguageModelV4({
      provider: "google.generative-ai",
      modelId: "gemini-2.5-flash",
      doGenerate: async () => {
        callA++;
        if (callA === 1) {
          return {
            content: [
              {
                type: "text",
                text: JSON.stringify({
                  summary: "خروجی با دو تکراری و یک تسک سالم",
                  tasks: [
                    {
                      tempId: "t1",
                      title: "طراحی پوستر کارگاه پایتون",
                      description: "تکراری ۱",
                      priority: "normal",
                      relativeDaysFromNow: 2,
                      dependsOnTempId: null,
                      subtasks: ["طراحی"],
                    },
                    {
                      tempId: "t2",
                      title: "رزرو کلاس کارگاه پایتون",
                      description: "تکراری ۲",
                      priority: "normal",
                      relativeDaysFromNow: 3,
                      dependsOnTempId: null,
                      subtasks: ["رزرو"],
                    },
                    {
                      tempId: "t3",
                      title: "ارسال گواهینامه شرکت‌کنندگان",
                      description: "تسک غیرتکراری سالم",
                      priority: "normal",
                      relativeDaysFromNow: 6,
                      dependsOnTempId: null,
                      subtasks: ["صدور گواهی"],
                    },
                  ],
                }),
              },
            ],
            finishReason: { unified: "stop", raw: "stop" },
            usage: makeUsage(120, 40),
            warnings: [],
          };
        }
        throw new APICallError({
          message: "Rate limit exceeded",
          url: "https://generativelanguage.googleapis.com",
          requestBodyValues: {},
          statusCode: 429,
          responseBody: JSON.stringify({ error: { message: "Rate limit exceeded" } }),
          isRetryable: false,
        });
      },
    });

    const partialRes = await decomposeGoalToTasks({
      goal: "برگزاری کارگاه پایتون",
      bitName: "BitRoad",
      existingTaskTitles: ["طراحی پوستر کارگاه پایتون", "رزرو کلاس کارگاه پایتون"],
      configOverride: { provider: "gemini", apiKey: "test-key" },
      _modelOverride: modelPartialFail,
    });

    expect(callA).toBe(2);
    expect(partialRes.source).toBe("gemini");
    expect(partialRes.repaired).toBe(false);
    expect(partialRes.tasks).toHaveLength(1);
    expect(partialRes.tasks[0].title).toBe("ارسال گواهینامه شرکت‌کنندگان");
    expect(partialRes.errorDetail).toContain("Rate limit exceeded");

    // Case B: primary has 0 surviving tasks and repair fails -> returns fallback with errorDetail
    let callB = 0;
    const modelZeroFail = new MockLanguageModelV4({
      provider: "google.generative-ai",
      modelId: "gemini-2.5-flash",
      doGenerate: async () => {
        callB++;
        if (callB === 1) {
          return {
            content: [
              {
                type: "text",
                text: JSON.stringify({
                  summary: "همه تکراری",
                  tasks: [
                    {
                      tempId: "t1",
                      title: "طراحی پوستر کارگاه پایتون",
                      description: "تکراری",
                      priority: "normal",
                      relativeDaysFromNow: 2,
                      dependsOnTempId: null,
                      subtasks: ["طراحی"],
                    },
                  ],
                }),
              },
            ],
            finishReason: { unified: "stop", raw: "stop" },
            usage: makeUsage(90, 30),
            warnings: [],
          };
        }
        throw new APICallError({
          message: "Upstream error",
          url: "https://generativelanguage.googleapis.com",
          requestBodyValues: {},
          statusCode: 500,
          responseBody: JSON.stringify({ error: { message: "Upstream error" } }),
          isRetryable: false,
        });
      },
    });

    const zeroRes = await decomposeGoalToTasks({
      goal: "برگزاری کارگاه پایتون",
      bitName: "BitRoad",
      existingTaskTitles: ["طراحی پوستر کارگاه پایتون"],
      configOverride: { provider: "gemini", apiKey: "test-key" },
      _modelOverride: modelZeroFail,
    });

    expect(callB).toBe(2);
    expect(zeroRes.source).toBe("fallback");
    expect(zeroRes.tasks.length).toBeGreaterThanOrEqual(4);
    expect(zeroRes.errorDetail).toContain("Upstream error");

    // Case C: repair returns valid JSON, but all tasks are still duplicates -> falls back without throwing and aggregates usage
    let callC = 0;
    const modelStillZero = new MockLanguageModelV4({
      provider: "google.generative-ai",
      modelId: "gemini-2.5-flash",
      doGenerate: async () => {
        callC++;
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({
                summary: "همچنان تکراری",
                tasks: [
                  {
                    tempId: "t1",
                    title: "طراحی پوستر کارگاه پایتون",
                    description: "تکراری",
                    priority: "normal",
                    relativeDaysFromNow: 2,
                    dependsOnTempId: null,
                    subtasks: ["طراحی"],
                  },
                ],
              }),
            },
          ],
          finishReason: { unified: "stop", raw: "stop" },
          usage: makeUsage(50, 20),
          warnings: [],
        };
      },
    });

    const stillZeroRes = await decomposeGoalToTasks({
      goal: "برگزاری کارگاه پایتون",
      bitName: "BitRoad",
      existingTaskTitles: ["طراحی پوستر کارگاه پایتون"],
      configOverride: { provider: "gemini", apiKey: "test-key" },
      _modelOverride: modelStillZero,
    });

    expect(callC).toBe(2);
    expect(stillZeroRes.source).toBe("fallback");
    expect(stillZeroRes.repaired).toBe(false);
    expect(stillZeroRes.usage).toEqual({
      inputTokens: 100,
      outputTokens: 40,
      totalTokens: 140,
    });
    expect(stillZeroRes.errorDetail).toBeTruthy();
  });

  it("grounds suggestedBitId and suggestedAssigneeId respecting Coordinator vs Secretary RBAC", async () => {
    const bits = [
      { id: "bit-road", name: "BitRoad", description: "کارگاه‌های مهارتی" },
      { id: "bit-media", name: "BitMedia", description: "رسانه و گرافیک" },
    ];
    const members = [
      {
        id: "u-sara",
        fullName: "سارا محمدی",
        bitRoles: [{ bitId: "bit-road", bitName: "BitRoad", role: "member" as const }],
        activeTaskCount: 1,
      },
      {
        id: "u-zahra",
        fullName: "زهرا شریفی",
        bitRoles: [{ bitId: "bit-media", bitName: "BitMedia", role: "coordinator" as const }],
        activeTaskCount: 1,
      },
    ];

    const secretaryPerms = resolveEffectivePermissions({
      associationRole: "secretary",
      bitMemberships: [],
    });
    const coordPerms = resolveEffectivePermissions({
      associationRole: "member",
      bitMemberships: [{ bitId: "bit-road", role: "coordinator" }],
    });

    const createModel = () =>
      new MockLanguageModelV4({
        provider: "google.generative-ai",
        modelId: "gemini-2.5-flash",
        doGenerate: async () => ({
          content: [
            {
              type: "text",
              text: JSON.stringify({
                summary: "هماهنگی کارگاه با همکاری BitMedia",
                tasks: [
                  {
                    tempId: "t1",
                    title: "هماهنگی مدرس کارگاه گیت",
                    description: "تعیین زمان",
                    suggestedBitName: "BitRoad",
                    suggestedAssigneeName: "سارا محمدی",
                    collaborationMode: "internal",
                    priority: "high",
                    relativeDaysFromNow: 2,
                    dependsOnTempId: null,
                    subtasks: ["تماس با مدرس"],
                  },
                  {
                    tempId: "t2",
                    title: "طراحی پوستر کارگاه گیت",
                    description: "طراحی گرافیکی",
                    suggestedBitName: "BitMedia",
                    suggestedAssigneeName: "زهرا شریفی",
                    collaborationMode: "outsourcing",
                    priority: "normal",
                    relativeDaysFromNow: 4,
                    dependsOnTempId: "t1",
                    subtasks: ["طراحی پوستر"],
                  },
                ],
              }),
            },
          ],
          finishReason: { unified: "stop", raw: "stop" },
          usage: makeUsage(150, 70),
          warnings: [],
        }),
      });

    const secCtx = compactContextData({
      associationName: "انجمن بیتوک",
      primaryBit: bits[0],
      allBits: bits,
      permissions: secretaryPerms,
      members,
    });
    const secResult = await decomposeGoalToTasks({
      goal: "کارگاه گیت",
      bitName: "BitRoad",
      groundedContext: secCtx,
      isSecretary: true,
      coordinatedBitIds: secretaryPerms.coordinatedBitIds,
      configOverride: { provider: "gemini", apiKey: "test-key" },
      _modelOverride: createModel(),
    });

    expect(secResult.tasks[0].suggestedBitId).toBe("bit-road");
    expect(secResult.tasks[0].suggestedAssigneeId).toBe("u-sara");
    expect(secResult.tasks[1].suggestedBitId).toBe("bit-media");
    expect(secResult.tasks[1].suggestedAssigneeId).toBe("u-zahra");

    const coordCtx = compactContextData({
      associationName: "انجمن بیتوک",
      primaryBit: bits[0],
      allBits: bits,
      permissions: coordPerms,
      members,
    });
    const coordResult = await decomposeGoalToTasks({
      goal: "کارگاه گیت",
      bitName: "BitRoad",
      groundedContext: coordCtx,
      isSecretary: false,
      coordinatedBitIds: coordPerms.coordinatedBitIds,
      configOverride: { provider: "gemini", apiKey: "test-key" },
      _modelOverride: createModel(),
    });

    expect(coordResult.tasks[0].suggestedBitId).toBe("bit-road");
    expect(coordResult.tasks[0].suggestedAssigneeId).toBe("u-sara");
    expect(coordResult.tasks[1].suggestedBitId).toBe("bit-media");
    expect(coordResult.tasks[1].suggestedAssigneeId).toBeNull();
  });

  it("POST /api/ai/decompose route passes groundedContext and RBAC flags to decomposeGoalToTasks", async () => {
    const mockGroundedContext = compactContextData({
      associationName: "انجمن تست",
      primaryBit: { id: "bit-1", name: "BitRoad", description: "کارگاه" },
      allBits: [{ id: "bit-1", name: "BitRoad", description: "کارگاه" }],
    });

    const buildDecomposeContextFromDbMock = vi
      .fn()
      .mockResolvedValue(mockGroundedContext);
    const decomposeGoalToTasksMock = vi.fn().mockResolvedValue({
      source: "gemini",
      model: "gemini-2.5-flash",
      summary: "برنامه تست",
      tasks: [],
    });

    const perms = resolveEffectivePermissions({
      associationRole: "member",
      bitMemberships: [{ bitId: "bit-1", role: "coordinator" }],
    });

    const dbSelectChain = {
      from: vi.fn().mockReturnThis(),
      where: vi.fn(),
    };
    let selectCall = 0;
    dbSelectChain.where.mockImplementation(() => {
      selectCall++;
      if (selectCall === 1) {
        return Promise.resolve([
          {
            id: "bit-1",
            associationId: "assoc-1",
            name: "BitRoad",
            description: "کارگاه",
          },
        ]);
      }
      return Promise.resolve([]);
    });

    vi.doMock("@/lib/api-helpers", () => ({
      getAuthedContextWithPerms: vi.fn().mockResolvedValue({
        user: { id: "user-1" },
        association: {
          id: "assoc-1",
          name: "انجمن تست",
          description: "توضیح",
        },
        activeTerm: { id: "term-1", isActive: true },
        permissions: perms,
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
        select: vi.fn(() => dbSelectChain),
      },
    }));

    vi.doMock("@/lib/ai/context-builder", () => ({
      buildDecomposeContextFromDb: buildDecomposeContextFromDbMock,
    }));

    vi.doMock("@/lib/ai-decomposer", () => ({
      decomposeGoalToTasks: decomposeGoalToTasksMock,
    }));

    const { POST } = await import("@/app/api/ai/decompose/route");
    const req = new Request("http://localhost/api/ai/decompose", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        goal: "برگزاری کارگاه تست و مستندسازی",
        bitId: "bit-1",
        tagId: null,
        targetDeadline: null,
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(buildDecomposeContextFromDbMock).toHaveBeenCalledTimes(1);
    expect(buildDecomposeContextFromDbMock).toHaveBeenCalledWith(
      expect.objectContaining({
        associationId: "assoc-1",
        termId: "term-1",
        permissions: perms,
        bit: { id: "bit-1", name: "BitRoad", description: "کارگاه" },
      })
    );
    expect(decomposeGoalToTasksMock).toHaveBeenCalledWith(
      expect.objectContaining({
        goal: "برگزاری کارگاه تست و مستندسازی",
        bitName: "BitRoad",
        groundedContext: mockGroundedContext,
        isSecretary: false,
        coordinatedBitIds: ["bit-1"],
      })
    );
  });
});
