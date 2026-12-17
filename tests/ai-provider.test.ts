import { describe, it, expect, afterEach, vi } from "vitest";
import { z } from "zod";
import { APICallError } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import {
  resolveAiRuntimeConfig,
  runStructuredObject,
} from "@/lib/ai/provider";

const SampleSchema = z.object({
  summary: z.string().min(1),
  count: z.number().int().min(1),
});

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

describe("AI Provider Layer", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it("keeps explicit model across all tiers and trims quotes/whitespace on apiKey", () => {
    const routerCfg = resolveAiRuntimeConfig("router", {
      provider: "gemini",
      apiKey: ' "k" ',
      model: "models/gemini-2.5-pro",
    });
    const decomposerCfg = resolveAiRuntimeConfig("decomposer", {
      provider: "gemini",
      apiKey: " k ",
      model: "gemini-2.5-pro",
    });
    const repairCfg = resolveAiRuntimeConfig("repair", {
      provider: "gemini",
      apiKey: "'k'",
      model: "gemini-2.5-pro",
    });

    expect(routerCfg).toEqual({
      provider: "gemini",
      apiKey: "k",
      model: "gemini-2.5-pro",
      explicitModel: true,
    });
    expect(decomposerCfg).toEqual({
      provider: "gemini",
      apiKey: "k",
      model: "gemini-2.5-pro",
      explicitModel: true,
    });
    expect(repairCfg).toEqual({
      provider: "gemini",
      apiKey: "k",
      model: "gemini-2.5-pro",
      explicitModel: true,
    });
  });

  it("applies Gemini tier defaults when no explicit model is set", () => {
    const routerCfg = resolveAiRuntimeConfig("router", {
      provider: "gemini",
      apiKey: "k",
    });
    const repairCfg = resolveAiRuntimeConfig("repair", {
      provider: "gemini",
      apiKey: "k",
    });
    const decomposerCfg = resolveAiRuntimeConfig("decomposer", {
      provider: "gemini",
      apiKey: "k",
    });

    expect(routerCfg).toEqual({
      provider: "gemini",
      apiKey: "k",
      model: "gemini-2.5-flash-lite",
      explicitModel: false,
    });
    expect(repairCfg).toEqual({
      provider: "gemini",
      apiKey: "k",
      model: "gemini-2.5-flash-lite",
      explicitModel: false,
    });
    expect(decomposerCfg).toEqual({
      provider: "gemini",
      apiKey: "k",
      model: "gemini-2.5-flash",
      explicitModel: false,
    });
  });

  it("resolves OpenAI vs custom/Groq defaults and respects explicit AI_MODEL", () => {
    const officialOpenAi = resolveAiRuntimeConfig("decomposer", {
      provider: "openai",
      apiKey: "k",
      baseUrl: "https://api.openai.com/v1",
    });
    const groqDefault = resolveAiRuntimeConfig("decomposer", {
      provider: "openai",
      apiKey: "k",
    });
    const customBase = resolveAiRuntimeConfig("router", {
      provider: "openai",
      apiKey: "k",
      baseUrl: "https://llm.custom-proxy.example/v1/",
    });

    expect(officialOpenAi).toEqual({
      provider: "openai",
      apiKey: "k",
      baseUrl: "https://api.openai.com/v1",
      model: "gpt-4o-mini",
      explicitModel: false,
    });
    expect(groqDefault).toEqual({
      provider: "openai",
      apiKey: "k",
      baseUrl: "https://api.groq.com/openai/v1",
      model: "llama-3.3-70b-versatile",
      explicitModel: false,
    });
    expect(customBase).toEqual({
      provider: "openai",
      apiKey: "k",
      baseUrl: "https://llm.custom-proxy.example/v1",
      model: "llama-3.3-70b-versatile",
      explicitModel: false,
    });

    process.env.AI_PROVIDER = "openai";
    process.env.AI_API_KEY = "env-key";
    process.env.AI_BASE_URL = "https://api.openai.com/v1";
    process.env.AI_MODEL = "gpt-4.1-mini";

    const envExplicit = resolveAiRuntimeConfig("router");
    expect(envExplicit).toEqual({
      provider: "openai",
      apiKey: "env-key",
      baseUrl: "https://api.openai.com/v1",
      model: "gpt-4.1-mini",
      explicitModel: true,
    });
  });

  it("does not leak process.env.AI_MODEL across providers when override.provider switches providers", () => {
    process.env.AI_PROVIDER = "openai";
    process.env.AI_MODEL = "llama-3.3-70b-versatile";

    const geminiOverride = resolveAiRuntimeConfig("decomposer", {
      provider: "gemini",
      apiKey: "gemini-key",
    });
    expect(geminiOverride).toEqual({
      provider: "gemini",
      apiKey: "gemini-key",
      model: "gemini-2.5-flash",
      explicitModel: false,
    });

    process.env.AI_PROVIDER = "gemini";
    process.env.AI_MODEL = "gemini-2.5-pro";

    const openaiOverride = resolveAiRuntimeConfig("router", {
      provider: "openai",
      apiKey: "openai-key",
      baseUrl: "https://api.openai.com/v1",
    });
    expect(openaiOverride).toEqual({
      provider: "openai",
      apiKey: "openai-key",
      baseUrl: "https://api.openai.com/v1",
      model: "gpt-4o-mini",
      explicitModel: false,
    });
  });

  it("returns errorDetail when API credentials are missing", () => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.AI_API_KEY;
    delete process.env.AI_BASE_URL;
    delete process.env.AI_PROVIDER;

    const missingGemini = resolveAiRuntimeConfig("decomposer");
    expect(missingGemini).toHaveProperty("errorDetail");

    const missingOpenAi = resolveAiRuntimeConfig("router", {
      provider: "openai",
    });
    expect(missingOpenAi).toHaveProperty("errorDetail");
  });

  it("returns structured data and token usage from runStructuredObject", async () => {
    const mockModel = new MockLanguageModelV4({
      provider: "google.generative-ai",
      modelId: "gemini-2.5-flash",
      doGenerate: async () => ({
        content: [
          {
            type: "text",
            text: JSON.stringify({ summary: "برنامه آماده است", count: 3 }),
          },
        ],
        finishReason: { unified: "stop", raw: "stop" },
        usage: makeUsage(100, 40),
        warnings: [],
      }),
    });

    const result = await runStructuredObject({
      tier: "decomposer",
      schema: SampleSchema,
      system: "system",
      prompt: "prompt",
      override: { provider: "gemini", apiKey: "k" },
      _modelOverride: mockModel,
    });

    expect(result).toEqual({
      ok: true,
      source: "gemini",
      model: "gemini-2.5-flash",
      data: { summary: "برنامه آماده است", count: 3 },
      usage: { inputTokens: 100, outputTokens: 40, totalTokens: 140 },
    });
  });

  it("falls back to plain JSON-text generation when Output.object throws schema-unsupported on custom OpenAI-compatible baseUrl", async () => {
    let callIndex = 0;
    const mockModel = new MockLanguageModelV4({
      provider: "openai-compatible.chat",
      modelId: "llama-3.3-70b-versatile",
      doGenerate: async (options) => {
        callIndex++;
        if (callIndex === 1) {
          expect(options.responseFormat?.type).toBe("json");
          throw new APICallError({
            message:
              "response_format with type json_schema is not supported for this model",
            url: "https://api.groq.com/openai/v1/chat/completions",
            requestBodyValues: {},
            statusCode: 400,
            responseBody: JSON.stringify({
              error: {
                message: "json_schema response_format is unsupported",
              },
            }),
            isRetryable: false,
          });
        }
        expect(options.responseFormat?.type).not.toBe("json");
        return {
          content: [
            {
              type: "text",
              text: '```json\n{"summary":"خروجی متنی جیسون","count":2}\n```',
            },
          ],
          finishReason: { unified: "stop", raw: "stop" },
          usage: makeUsage(80, 25),
          warnings: [],
        };
      },
    });

    const result = await runStructuredObject({
      tier: "decomposer",
      schema: SampleSchema,
      system: "system",
      prompt: "prompt",
      override: {
        provider: "openai",
        apiKey: "k",
        baseUrl: "https://api.groq.com/openai/v1",
      },
      _modelOverride: mockModel,
    });

    expect(callIndex).toBe(2);
    expect(result).toEqual({
      ok: true,
      source: "openai_compatible",
      model: "llama-3.3-70b-versatile",
      data: { summary: "خروجی متنی جیسون", count: 2 },
      usage: { inputTokens: 80, outputTokens: 25, totalTokens: 105 },
    });
  });

  it("returns ok: false with errorDetail on HTTP 400 or timeout without throwing", async () => {
    let calls400 = 0;
    const badKeyModel = new MockLanguageModelV4({
      provider: "google.generative-ai",
      modelId: "gemini-2.5-flash-lite",
      doGenerate: async () => {
        calls400++;
        throw new APICallError({
          message: "API key not valid. Please pass a valid API key.",
          url: "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent",
          requestBodyValues: {},
          statusCode: 400,
          responseBody: JSON.stringify({
            error: {
              code: 400,
              message: "API key not valid. Please pass a valid API key.",
              status: "INVALID_ARGUMENT",
            },
          }),
          isRetryable: false,
        });
      },
    });

    const err400 = await runStructuredObject({
      tier: "router",
      schema: SampleSchema,
      system: "system",
      prompt: "prompt",
      override: { provider: "gemini", apiKey: "bad-key" },
      _modelOverride: badKeyModel,
    });

    expect(calls400).toBe(1);
    expect(err400.ok).toBe(false);
    if (!err400.ok) {
      expect(err400.errorDetail).toContain("HTTP 400");
      expect(err400.errorDetail).toContain("API key not valid");
    }

    const timeoutModel = new MockLanguageModelV4({
      provider: "openai-compatible.chat",
      modelId: "llama-3.3-70b-versatile",
      doGenerate: async ({ abortSignal }) =>
        new Promise((_, reject) => {
          abortSignal?.addEventListener("abort", () => {
            const err = new Error("The operation timed out.");
            err.name = "TimeoutError";
            reject(err);
          });
        }),
    });

    const errTimeout = await runStructuredObject({
      tier: "decomposer",
      schema: SampleSchema,
      system: "system",
      prompt: "prompt",
      timeoutMs: 30,
      override: {
        provider: "openai",
        apiKey: "k",
        baseUrl: "https://api.groq.com/openai/v1",
      },
      _modelOverride: timeoutModel,
    });

    expect(errTimeout.ok).toBe(false);
    if (!errTimeout.ok) {
      expect(errTimeout.errorDetail.toLowerCase()).toContain("timeout");
    }
  });
});
