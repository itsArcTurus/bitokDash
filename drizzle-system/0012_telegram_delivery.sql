CREATE TABLE telegram_connections (
 user_id TEXT PRIMARY KEY NOT NULL REFERENCES system_users(id),
 chat_id TEXT UNIQUE,
 connected_at TEXT,
 token_hash TEXT UNIQUE,
 token_expires_at TEXT
);
--> statement-breakpoint
CREATE TABLE telegram_deliveries (
 notification_id TEXT PRIMARY KEY NOT NULL REFERENCES system_notifications(id),
 chat_id TEXT NOT NULL,
 attempts INTEGER NOT NULL DEFAULT 0,
 next_attempt_at TEXT NOT NULL,
 delivered_at TEXT,
 stopped_at TEXT,
 last_error TEXT
);
--> statement-breakpoint
CREATE INDEX telegram_delivery_pending ON telegram_deliveries(next_attempt_at) WHERE delivered_at IS NULL AND stopped_at IS NULL;
--> statement-breakpoint
CREATE TABLE integration_state (
 key TEXT PRIMARY KEY NOT NULL,
 value TEXT NOT NULL,
 lease_until TEXT
);
