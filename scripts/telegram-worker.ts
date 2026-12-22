import { loadEnvConfig } from "@next/env";
loadEnvConfig(process.cwd(), false, { info() {}, error() {} });
async function main() {
  const { deliverTelegramNotifications } = await import("../src/lib/telegram/worker");
  const { telegramConfigured } = await import("../src/lib/telegram/connections");
  if (!telegramConfigured()) throw Error("Configure relay URL, secret and bot username.");
  if (process.env.TELEGRAM_RECEIVE_MODE === "polling") {
    const { relayRequest } = await import("../src/lib/relay-client");
    const response = await relayRequest("telegram", { method: "getWebhookInfo", payload: {} });
    const info = await response.json();
    if (!info.ok || info.result?.url) throw Error("Dedicated polling mode requires a bot without an active webhook.");
  }
  let stopping = false;
  process.on("SIGTERM", () => { stopping = true; });
  process.on("SIGINT", () => { stopping = true; });
  while (!stopping) {
    try { await deliverTelegramNotifications(); }
    catch { console.error("Telegram worker failed. Retrying in 10 seconds."); }
    if (!stopping) await new Promise(resolve => setTimeout(resolve, 10000));
  }
  const { systemClient } = await import("../src/db/system-db");
  systemClient.close();
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
