import { describe, it, expect, vi, afterEach } from "vitest";
import { decomposeGoalToTasks } from "@/lib/ai-decomposer";

describe("AI Goal-to-Tasks Decomposer", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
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
    }
  });

  it("falls back gracefully when external AI endpoint fails or returns invalid JSON", async () => {
    process.env.AI_PROVIDER = "gemini";
    process.env.GEMINI_API_KEY = "fake-key";

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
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
                      dependsOnTempId: null,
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
    expect(fetchSpy).toHaveBeenCalledWith(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
      expect.objectContaining({
        headers: expect.objectContaining({
          "x-goog-api-key": "secretary-secret-key",
        }),
      })
    );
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
});
