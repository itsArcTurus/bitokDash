import { consumeTelegramLink } from "./connections";
import { systemClient } from "@/db/system-db";
import { relayRequest } from "@/lib/relay-client";
import { getCirclePermissions } from "@/lib/system-permissions";

type TelegramResult = { ok: boolean; error_code?: number; parameters?: { retry_after?: number }; result?: unknown };
async function telegram(method: string, payload: object): Promise<TelegramResult> {
  const response = await relayRequest("telegram", { method, payload }, AbortSignal.timeout(20000));
  const result = await response.json();
  if (!response.ok && !result.error_code) throw Error("Relay unavailable");
  return result;
}

export async function deliverTelegramNotifications() {
  const owner = crypto.randomUUID();
  const now = () => new Date().toISOString();
  const lease = () => new Date(Date.now() + 60000).toISOString();
  await systemClient.execute("INSERT OR IGNORE INTO integration_state(key,value) VALUES('telegram-offset','0')");
  const lock = await systemClient.execute({
    sql: "INSERT INTO integration_state(key,value,lease_until) VALUES('telegram-worker',?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,lease_until=excluded.lease_until WHERE integration_state.lease_until IS NULL OR integration_state.lease_until < ? RETURNING key",
    args: [owner, lease(), now()],
  });
  if (!lock.rows.length) return;
  try {
    if (process.env.TELEGRAM_RECEIVE_MODE === "polling") {
      const offset = await systemClient.execute("SELECT value FROM integration_state WHERE key='telegram-offset'");
      const updates = await telegram("getUpdates", { offset: Number(offset.rows[0].value) });
      if (!updates.ok) throw Error("Telegram updates unavailable. Check bot webhook configuration.");
      for (const update of updates.result as Array<{ update_id: number; message?: { text?: string; chat: { id: number; type: string }; from?: { id: number } } }>) {
        const message = update.message;
        const token = message?.text?.match(/^\/start(?:@[a-zA-Z0-9_]+)? (?:bitok_)?([a-zA-Z0-9_-]{32})$/)?.[1];
        if (token && message?.chat.type === "private" && message.from?.id === message.chat.id) {
          await consumeTelegramLink(token, String(message.chat.id));
        }
        await systemClient.execute({ sql: "UPDATE integration_state SET value=? WHERE key='telegram-offset'", args: [String(update.update_id + 1)] });
      }
    }
    await systemClient.execute({
      sql: "INSERT OR IGNORE INTO telegram_deliveries(notification_id,chat_id,next_attempt_at) SELECT n.id,c.chat_id,? FROM system_notifications n JOIN telegram_connections c ON c.user_id=n.recipient_id JOIN system_users u ON u.id=n.recipient_id WHERE c.chat_id IS NOT NULL AND u.is_active=1 AND n.created_at>=c.connected_at",
      args: [now()],
    });
    const jobs = await systemClient.execute({
      sql: "SELECT d.*,n.recipient_id,n.circle_id,n.title,n.body FROM telegram_deliveries d JOIN system_notifications n ON n.id=d.notification_id WHERE d.delivered_at IS NULL AND d.stopped_at IS NULL AND d.next_attempt_at<=? ORDER BY d.next_attempt_at LIMIT 20",
      args: [now()],
    });
    for (const job of jobs.rows) {
      const renewed = await systemClient.execute({ sql: "UPDATE integration_state SET lease_until=? WHERE key='telegram-worker' AND value=? AND lease_until>? RETURNING key", args: [lease(), owner, now()] });
      if (!renewed.rows.length) return;
      const connection = await systemClient.execute({ sql: "SELECT c.chat_id FROM telegram_connections c JOIN system_users u ON u.id=c.user_id WHERE c.user_id=? AND u.is_active=1", args: [job.recipient_id] });
      const permissions = job.circle_id ? await getCirclePermissions(String(job.recipient_id), String(job.circle_id)) : null;
      if (connection.rows[0]?.chat_id !== job.chat_id || (job.circle_id && !permissions?.canView)) {
        await systemClient.execute({ sql: "UPDATE telegram_deliveries SET stopped_at=? WHERE notification_id=?", args: [now(), job.notification_id] });
        continue;
      }
      const text = (String(job.title) + "\n" + String(job.body ?? "") + "\n" + (process.env.APP_URL ?? "")).slice(0, 4000);
      let result: TelegramResult;
      try { result = await telegram("sendMessage", { chat_id: job.chat_id, text }); }
      catch { result = { ok: false }; }
      const attempts = Number(job.attempts) + 1;
      const permanent = result.error_code === 403 || result.error_code === 400;
      const delay = Math.max(result.parameters?.retry_after ?? 0, Math.min(3600, 15 * 2 ** Math.min(attempts, 8)));
      await systemClient.execute({
        sql: "UPDATE telegram_deliveries SET attempts=?,delivered_at=?,stopped_at=?,next_attempt_at=?,last_error=? WHERE notification_id=?",
        args: [attempts, result.ok ? now() : null, permanent ? now() : null, new Date(Date.now() + delay * 1000).toISOString(), result.ok ? null : String(result.error_code ?? "network"), job.notification_id],
      });
      if (result.error_code === 429) break;
    }
  } finally {
    await systemClient.execute({ sql: "UPDATE integration_state SET lease_until=NULL WHERE key='telegram-worker' AND value=?", args: [owner] });
  }
}
