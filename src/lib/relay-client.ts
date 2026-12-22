export function relayConfigured() {
  return Boolean(process.env.BITOK_RELAY_URL && process.env.BITOK_RELAY_SECRET);
}

export async function relayRequest(path: "ai" | "telegram", payload: unknown, signal?: AbortSignal) {
  const base = process.env.BITOK_RELAY_URL;
  const secret = process.env.BITOK_RELAY_SECRET;
  if (!base || !secret || !base.startsWith("https://")) throw Error("واسط ارتباطی تنظیم نشده است.");
  return fetch(base.replace(/\/$/, "") + "/api/" + path, {
    method: "POST", headers: { Authorization: "Bearer " + secret, "Content-Type": "application/json" },
    body: JSON.stringify(payload), redirect: "error", signal: signal ?? AbortSignal.timeout(95000),
  });
}

/** Only provider traffic is forwarded. Permission checks and prompts remain on the application server. */
export function relayAiFetch(provider: "gemini" | "openai"): typeof fetch {
  return async (input, init) => {
  const request = new Request(input, init);
  const target = new URL(request.url);
  return relayRequest("ai", { provider, path: target.pathname, payload: await request.json() }, request.signal);
  };
}
