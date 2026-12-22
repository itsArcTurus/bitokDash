import { relayConfigured, relayAiFetch } from "../relay-client";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import {
  APICallError,
  NoObjectGeneratedError,
  NoOutputGeneratedError,
  Output,
  UnsupportedFunctionalityError,
  generateText,
  type LanguageModel,
  type LanguageModelUsage,
} from "ai";
import { z } from "zod";
import type {
  AiConfigOverride,
  AiRuntimeConfig,
  AiTier,
  AiUsage,
} from "./types";

export type { AiTier, AiRuntimeConfig, AiUsage, AiConfigOverride } from "./types";

const DEFAULT_GROQ_BASE_URL = "https://api.groq.com/openai/v1";
const DEFAULT_TIMEOUT_MS = 30_000;

function normalizeApiKey(raw?: string): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw.trim().replace(/^["']+|["']+$/g, "").trim();
  return cleaned || undefined;
}

function normalizeBaseUrl(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim().replace(/\/+$/, "");
  return trimmed || undefined;
}

function normalizeGeminiModel(raw: string): string {
  return raw.trim().replace(/^models\//i, "");
}

function isOfficialOpenAiBaseUrl(baseUrl?: string): boolean {
  if (!baseUrl) return false;
  return /^https?:\/\/api\.openai\.com(?:\/|$)/i.test(baseUrl);
}

function resolveOpenAiRuntimeConfig(opts: {
  tier: AiTier;
  override?: AiConfigOverride;
  overrideKey?: string;
  explicitModelRaw: string;
}): AiRuntimeConfig | { errorDetail: string } {
  const { override, overrideKey, explicitModelRaw } = opts;
  const apiKey = relayConfigured() ? "relay" : overrideKey ?? normalizeApiKey(process.env.AI_API_KEY);
  const baseUrl =
    normalizeBaseUrl(override?.baseUrl) ||
    normalizeBaseUrl(process.env.AI_BASE_URL) ||
    (overrideKey ? DEFAULT_GROQ_BASE_URL : relayConfigured() ? "https://api.openai.com/v1" : undefined);

  if (!baseUrl || !apiKey) {
    return {
      errorDetail: "کلید API یا Base URL سرویس سازگار با OpenAI ثبت نشده است.",
    };
  }

  const explicitModel = Boolean(explicitModelRaw);
  const model = explicitModel
    ? explicitModelRaw
    : isOfficialOpenAiBaseUrl(baseUrl)
      ? "gpt-4o-mini"
      : "llama-3.3-70b-versatile";

  return {
    provider: "openai",
    apiKey,
    baseUrl,
    model,
    explicitModel,
  };
}

/**
 * Resolves the runtime AI provider, credentials, base URL, and model for a given tier.
 * Precedence: explicit `override` -> `process.env`. When `override.model` or `AI_MODEL`
 * is set, every tier uses that exact model; otherwise tier defaults apply.
 */
export function resolveAiRuntimeConfig(
  tier: AiTier,
  override?: AiConfigOverride
): AiRuntimeConfig | { errorDetail: string } {
  const envProviderRaw = (process.env.AI_PROVIDER || "").trim().toLowerCase();
  const effectiveEnvProvider: "gemini" | "openai" =
    envProviderRaw === "openai"
      ? "openai"
      : envProviderRaw === "gemini"
        ? "gemini"
        : !normalizeApiKey(process.env.GEMINI_API_KEY) &&
            normalizeApiKey(process.env.AI_API_KEY) &&
            normalizeBaseUrl(process.env.AI_BASE_URL)
          ? "openai"
          : "gemini";
  const provider: "gemini" | "openai" =
    override?.provider ?? effectiveEnvProvider;
  const overrideKey = normalizeApiKey(override?.apiKey);
  const shouldInheritEnvModel =
    !override?.provider || override.provider === effectiveEnvProvider;
  const explicitModelRaw =
    override?.model?.trim() ||
    (shouldInheritEnvModel ? process.env.AI_MODEL?.trim() : "") ||
    "";

  if (provider === "gemini") {
    const geminiKey =
      relayConfigured() ? "relay" : overrideKey ?? normalizeApiKey(process.env.GEMINI_API_KEY);

    if (geminiKey) {
      const explicitModel = Boolean(explicitModelRaw);
      const model = explicitModel
        ? normalizeGeminiModel(explicitModelRaw)
        : tier === "decomposer"
          ? "gemini-2.5-flash"
          : "gemini-3.5-flash-lite";
      const baseUrl = normalizeBaseUrl(override?.baseUrl);

      return {
        provider: "gemini",
        apiKey: geminiKey,
        ...(baseUrl ? { baseUrl } : {}),
        model,
        explicitModel,
      };
    }

    // Preserve fallback to env OpenAI-compatible config when provider wasn't explicitly pinned to gemini
    if (
      !override?.provider &&
      normalizeApiKey(process.env.AI_API_KEY) &&
      normalizeBaseUrl(process.env.AI_BASE_URL)
    ) {
      return resolveOpenAiRuntimeConfig({
        tier,
        override,
        overrideKey,
        explicitModelRaw,
      });
    }

    return { errorDetail: "کلید GEMINI_API_KEY ثبت نشده است." };
  }

  return resolveOpenAiRuntimeConfig({
    tier,
    override,
    overrideKey,
    explicitModelRaw,
  });
}

function createLanguageModel(config: AiRuntimeConfig): LanguageModel {
  if (config.provider === "gemini") {
    const google = createGoogleGenerativeAI({
      apiKey: config.apiKey,
      ...(relayConfigured() ? { fetch: relayAiFetch(config.provider) } : {}),
      ...(config.baseUrl ? { baseURL: config.baseUrl } : {}),
    });
    return google(config.model);
  }

  const openaiCompatible = createOpenAICompatible({
    name: "openai-compatible",
    apiKey: config.apiKey,
    ...(relayConfigured() ? { fetch: relayAiFetch(config.provider) } : {}),
    baseURL: config.baseUrl!,
  });
  return openaiCompatible.chatModel(config.model);
}

function extractUsage(usage?: LanguageModelUsage): AiUsage | undefined {
  if (!usage) return undefined;
  const { inputTokens, outputTokens, totalTokens } = usage;
  if (
    inputTokens === undefined &&
    outputTokens === undefined &&
    totalTokens === undefined
  ) {
    return undefined;
  }
  return { inputTokens, outputTokens, totalTokens };
}

function extractJsonText(raw: string): string {
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    return fenceMatch[1].trim();
  }
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

function isTimeoutError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  if (err.name === "TimeoutError" || err.name === "AbortError") return true;
  return err.cause ? isTimeoutError(err.cause) : false;
}

function isSchemaUnsupportedError(err: unknown): boolean {
  if (UnsupportedFunctionalityError.isInstance(err)) return true;

  const parts: string[] = [];
  if (err instanceof Error) parts.push(err.message);
  if (APICallError.isInstance(err) && err.responseBody) {
    parts.push(err.responseBody);
  }
  if (err instanceof Error && err.cause instanceof Error) {
    parts.push(err.cause.message);
  }
  const combined = parts.join(" ");

  return /json_schema|response_format|structured[_\s-]?output|grammar|schema.*not.*support|unsupported.*schema|does not support.*json/i.test(
    combined
  );
}

/**
 * Normalizes AI SDK and HTTP errors into concise, user-safe diagnostic strings.
 */
export function readAiErrorDetail(
  err: unknown,
  timeoutMs = DEFAULT_TIMEOUT_MS
): string {
  if (isTimeoutError(err)) {
    const secs = Math.max(1, Math.round(timeoutMs / 1000));
    return `زمان پاسخ‌گویی API تمام شد (Timeout ${secs}s).`;
  }

  if (APICallError.isInstance(err)) {
    const statusPrefix = err.statusCode ? `HTTP ${err.statusCode}` : "HTTP Error";
    if (err.responseBody) {
      try {
        const parsed = JSON.parse(err.responseBody) as {
          error?: { message?: string; status?: string };
          message?: string;
        };
        const msg = parsed?.error?.message || parsed?.message;
        const status = parsed?.error?.status;
        if (msg) {
          return `${statusPrefix}${status ? ` (${status})` : ""}: ${msg}`;
        }
      } catch {
        // non-JSON error body
      }
      return `${statusPrefix}: ${err.responseBody.slice(0, 200)}`;
    }
    return `${statusPrefix}: ${err.message}`;
  }

  if (NoObjectGeneratedError.isInstance(err)) {
    return "ساختار JSON خروجی مدل با قالب مورد انتظار همخوانی نداشت.";
  }

  if (NoOutputGeneratedError.isInstance(err)) {
    return "پاسخ معتبری از مدل دریافت نشد.";
  }

  if (err instanceof Error) {
    return err.message;
  }

  return "خطای ناشناخته در ارتباط با API.";
}

/**
 * Executes a schema-validated structured object call via AI SDK `generateText` + `Output.object`.
 * On custom OpenAI-compatible endpoints that reject strict `json_schema` response formats,
 * falls back once to plain JSON-text generation + Zod validation. Never throws.
 */
export async function runStructuredObject<T>(opts: {
  tier: AiTier;
  schema: z.ZodType<T>;
  system: string;
  prompt: string;
  temperature?: number;
  timeoutMs?: number;
  override?: AiConfigOverride;
  _modelOverride?: LanguageModel;
}): Promise<
  | {
      ok: true;
      source: "gemini" | "openai_compatible";
      model: string;
      data: T;
      usage?: AiUsage;
    }
  | { ok: false; errorDetail: string }
> {
  const resolved = resolveAiRuntimeConfig(opts.tier, opts.override);
  if ("errorDetail" in resolved) {
    return { ok: false, errorDetail: resolved.errorDetail };
  }

  const source: "gemini" | "openai_compatible" =
    resolved.provider === "gemini" ? "gemini" : "openai_compatible";
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const model = opts._modelOverride ?? createLanguageModel(resolved);

  try {
    const result = await generateText({
      model,
      instructions: opts.system,
      prompt: opts.prompt,
      output: Output.object({ schema: opts.schema }),
      temperature: opts.temperature,
      abortSignal: AbortSignal.timeout(timeoutMs),
    });

    return {
      ok: true,
      source,
      model: resolved.model,
      data: result.output,
      usage: extractUsage(result.usage),
    };
  } catch (err) {
    const canFallbackToPlainJson =
      resolved.provider === "openai" &&
      !isOfficialOpenAiBaseUrl(resolved.baseUrl) &&
      isSchemaUnsupportedError(err);

    if (!canFallbackToPlainJson) {
      return {
        ok: false,
        errorDetail: readAiErrorDetail(err, timeoutMs),
      };
    }

    try {
      const fallbackResult = await generateText({
        model,
        instructions: `${opts.system}\n\nفقط و دقیقاً یک JSON معتبر برگردان و هیچ متن اضافه‌ای ننویس.`,
        prompt: opts.prompt,
        temperature: opts.temperature,
        abortSignal: AbortSignal.timeout(timeoutMs),
      });

      const rawJson = extractJsonText(fallbackResult.text);
      if (!rawJson) {
        return { ok: false, errorDetail: "پاسخ خالی از مدل دریافت شد." };
      }

      const parsedJson: unknown = JSON.parse(rawJson);
      const validated = opts.schema.safeParse(parsedJson);
      if (!validated.success) {
        return {
          ok: false,
          errorDetail: "ساختار JSON خروجی مدل با قالب مورد انتظار همخوانی نداشت.",
        };
      }

      return {
        ok: true,
        source,
        model: resolved.model,
        data: validated.data,
        usage: extractUsage(fallbackResult.usage),
      };
    } catch (fallbackErr) {
      return {
        ok: false,
        errorDetail: readAiErrorDetail(fallbackErr, timeoutMs),
      };
    }
  }
}
