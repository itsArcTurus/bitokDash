import { describe, expect, it, vi } from "vitest";
import { handleRelay } from "../relay/lib/handler.js";
const env = { NODE_ENV: "test" as const, RELAY_SECRET: "a".repeat(48), GEMINI_API_KEY: "upstream-only", TELEGRAM_BOT_TOKEN: "bot-secret", AI_ALLOWED_MODELS: "test-model" };
const request = (path: string, input: unknown, key = env.RELAY_SECRET) => new Request("https://relay.test/api/" + path, {
  method: "POST", headers: { authorization: "Bearer " + key }, body: JSON.stringify(input),
});
describe("restricted integration relay", () => {
  it("rejects unauthorized calls, arbitrary destinations, invalid methods and models", async () => {
    const transport = vi.fn();
    expect((await handleRelay(request("ai", {}, "wrong"), env, transport)).status).toBe(401);
    expect((await handleRelay(request("ai", {provider:"gemini", path:"/v1beta/models/wrong:generateContent", payload:{} }), env, transport)).status).toBe(400);
    expect((await handleRelay(request("ai", {provider:"gemini", path:"https://other.test", payload:{} }), env, transport)).status).toBe(400);
    expect((await handleRelay(request("telegram", {method:"deleteWebhook"}), env, transport)).status).toBe(400);
    expect(transport).not.toHaveBeenCalled();
  });
  it("keeps provider secrets upstream and preserves structured and streaming responses", async () => {
    const transport = vi.fn<typeof fetch>(async () => new Response('{"candidates":[]}', {headers:{"content-type":"application/json"}}));
    const response = await handleRelay(request("ai", {provider:"gemini",path:"/v1beta/models/test-model:generateContent",payload:{contents:[]}}), env, transport);
    expect(await response.json()).toEqual({candidates:[]});
    expect(transport.mock.calls[0][0]).toBe("https://generativelanguage.googleapis.com/v1beta/models/test-model:generateContent");
    expect(new Headers(transport.mock.calls[0][1]?.headers).get("x-goog-api-key")).toBe("upstream-only");
    expect(response.headers.get("x-goog-api-key")).toBeNull();
  });
  it("preserves Telegram rate limits and prevents caller-supplied bot credentials", async () => {
    const transport = vi.fn<typeof fetch>(async () => Response.json({ok:false,error_code:429,parameters:{retry_after:30}}, {status:429}));
    const response = await handleRelay(request("telegram", {method:"sendMessage",payload:{chat_id:"123",text:"hello",parse_mode:"HTML"}}), env, transport);
    expect(response.status).toBe(429);
    expect((await response.json()).parameters.retry_after).toBe(30);
    expect(transport.mock.calls[0][0]).toBe("https://api.telegram.org/botbot-secret/sendMessage");
    expect(JSON.parse(String(transport.mock.calls[0][1]?.body)).parse_mode).toBeUndefined();
  });
});
