import { createHash, randomBytes } from "node:crypto";
import { systemClient } from "@/db/system-db";
import { relayConfigured } from "@/lib/relay-client";

export function telegramConfigured() {
  return relayConfigured() && /^[a-zA-Z0-9_]+$/.test(process.env.TELEGRAM_BOT_USERNAME ?? "");
}

export async function telegramStatus(userId: string) {
  const result = await systemClient.execute({ sql: "SELECT chat_id FROM telegram_connections WHERE user_id = ?", args: [userId] });
  return { available: telegramConfigured(), connected: Boolean(result.rows[0]?.chat_id) };
}

export async function createTelegramLink(userId: string) {
  if (!telegramConfigured()) throw Error("اتصال تلگرام هنوز تنظیم نشده است.");
  const token = randomBytes(24).toString("base64url");
  const expiresAt = new Date(Date.now() + 10 * 60000).toISOString();
  await systemClient.execute({
    sql: "INSERT INTO telegram_connections(user_id, token_hash, token_expires_at) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET token_hash=excluded.token_hash, token_expires_at=excluded.token_expires_at",
    args: [userId, createHash("sha256").update(token).digest("hex"), expiresAt],
  });
  return { url: "https://t.me/" + process.env.TELEGRAM_BOT_USERNAME + "?start=" + token, expiresAt };
}

export async function disconnectTelegram(userId: string) {
  await systemClient.batch([
    { sql: "DELETE FROM telegram_connections WHERE user_id = ?", args: [userId] },
    { sql: "UPDATE telegram_deliveries SET stopped_at = ? WHERE delivered_at IS NULL AND notification_id IN (SELECT id FROM system_notifications WHERE recipient_id = ?)", args: [new Date().toISOString(), userId] },
  ], "write");
}
