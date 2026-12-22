import { timingSafeEqual } from "node:crypto";

export async function handleRelay(request, env = process.env, transport = fetch) {
  const secret = env.RELAY_SECRET;
  const supplied = request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (!secret || secret.length < 32) return Response.json({ error: "Relay is not configured" }, { status: 503 });
  const a = Buffer.from(secret), b = Buffer.from(supplied);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  if (request.method !== "POST") return Response.json({ error: "Method not allowed" }, { status: 405 });
  let input;
  try {
    const raw = await request.text();
    if (Buffer.byteLength(raw) > 524288) return Response.json({ error: "Request too large" }, { status: 413 });
    input = JSON.parse(raw);
  } catch { return Response.json({ error: "Invalid JSON" }, { status: 400 }); }
  if (!input || typeof input !== "object" || Array.isArray(input)) return Response.json({ error: "Invalid request" }, { status: 400 });
  let target, key, headers = { "Content-Type": "application/json" }, payload;
  const route = new URL(request.url).pathname;
  if (route === "/api/ai") {
    payload = input.payload;
    if (!payload || typeof payload !== "object" || Array.isArray(payload))
      return Response.json({ error: "Invalid payload" }, { status: 400 });
    const allowed = (env.AI_ALLOWED_MODELS ?? "").split(",").map(s => s.trim()).filter(Boolean);
    const model = input.provider === "gemini" ? input.path?.match(/^\/v1beta\/models\/([a-zA-Z0-9._-]+):(generateContent|streamGenerateContent)$/)?.[1] : payload.model;
    if (!allowed.length || !allowed.includes(model)) return Response.json({ error: "Model not allowed" }, { status: 400 });
    if (input.provider === "gemini") {
      key = env.GEMINI_API_KEY;
      target = "https://generativelanguage.googleapis.com" + input.path + (input.path.endsWith(":streamGenerateContent") ? "?alt=sse" : "");
      headers["x-goog-api-key"] = key;
    } else if (input.provider === "openai") {
      key = env.AI_API_KEY;
      target = (env.AI_BASE_URL ?? "https://api.openai.com/v1").replace(/\/$/, "") + "/chat/completions";
      headers.Authorization = "Bearer " + key;
    } else return Response.json({ error: "Invalid provider" }, { status: 400 });
  } else if (route === "/api/telegram") {
    if (!["sendMessage", "getUpdates", "getWebhookInfo", "getMe"].includes(input.method)) return Response.json({ error: "Invalid method" }, { status: 400 });
    payload = input.payload ?? {};
    if (input.method === "sendMessage") {
      if (!/^[0-9]+$/.test(String(payload.chat_id)) || typeof payload.text !== "string" || payload.text.length > 4096)
        return Response.json({ error: "Invalid message" }, { status: 400 });
      payload = { chat_id: payload.chat_id, text: payload.text, link_preview_options: { is_disabled: true } };
    } else if (input.method === "getUpdates") {
      if (!Number.isSafeInteger(payload.offset) || payload.offset < 0) return Response.json({ error: "Invalid offset" }, { status: 400 });
      payload = { offset: payload.offset, timeout: 0, limit: 100, allowed_updates: ["message"] };
    } else payload = {};
    key = env.TELEGRAM_BOT_TOKEN;
    target = "https://api.telegram.org/bot" + key + "/" + input.method;
  } else return Response.json({ error: "Not found" }, { status: 404 });
  if (!key) return Response.json({ error: "Provider is not configured" }, { status: 503 });
  try {
    const result = await transport(target, { method: "POST", headers, body: JSON.stringify(payload), redirect: "error", signal: AbortSignal.timeout(90000) });
    return new Response(result.body, { status: result.status, headers: { "Content-Type": result.headers.get("content-type") ?? "application/json", "Cache-Control": "no-store" } });
  } catch { return Response.json({ error: "Upstream unavailable" }, { status: 502 }); }
}
