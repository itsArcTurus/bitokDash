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
  return { url: "https://t.me/" + process.env.TELEGRAM_BOT_USERNAME + "?start=bitok_" + token, expiresAt };
}

export async function disconnectTelegram(userId: string) {
  await systemClient.batch([
    { sql: "DELETE FROM telegram_connections WHERE user_id = ?", args: [userId] },
    { sql: "UPDATE telegram_deliveries SET stopped_at = ? WHERE delivered_at IS NULL AND notification_id IN (SELECT id FROM system_notifications WHERE recipient_id = ?)", args: [new Date().toISOString(), userId] },
  ], "write");
}

/** Called only by the authenticated bot service, or the explicitly enabled dedicated receiver. */
export async function consumeTelegramLink(token: string, chatId: string) {
  const hash = createHash("sha256").update(token).digest("hex");
  const now = new Date().toISOString();
  const tx = await systemClient.transaction("write");
  try {
    await tx.execute({ sql: "DELETE FROM integration_state WHERE key LIKE 'telegram-link:%' AND lease_until < ?", args: [now] });
    const pending = await tx.execute({
      sql: "SELECT c.user_id,c.token_expires_at FROM telegram_connections c JOIN system_users u ON u.id=c.user_id WHERE c.token_hash=? AND c.token_expires_at>? AND u.is_active=1",
      args: [hash, now],
    });
    const user = pending.rows[0];
    if (!user) {
      const previous = await tx.execute({
        sql: "SELECT c.chat_id FROM integration_state s JOIN telegram_connections c ON c.user_id=s.value JOIN system_users u ON u.id=c.user_id WHERE s.key=? AND s.lease_until>? AND c.chat_id=? AND u.is_active=1",
        args: ["telegram-link:" + hash, now, chatId],
      });
      await tx.commit();
      return Boolean(previous.rows.length);
    }
    await tx.execute({ sql: "DELETE FROM telegram_connections WHERE chat_id=? AND user_id<>?", args: [chatId, user.user_id] });
    await tx.execute({ sql: "UPDATE telegram_connections SET chat_id=?,connected_at=?,token_hash=NULL,token_expires_at=NULL WHERE user_id=?", args: [chatId, now, user.user_id] });
    await tx.execute({ sql: "INSERT INTO integration_state(key,value,lease_until) VALUES(?,?,?)", args: ["telegram-link:" + hash, user.user_id, user.token_expires_at] });
    await tx.commit();
    return true;
  } finally { tx.close(); }
}
