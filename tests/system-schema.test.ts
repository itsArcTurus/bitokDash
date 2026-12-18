import { readFileSync, readdirSync } from "node:fs";
import { createClient } from "@libsql/client";
import { describe, expect, it } from "vitest";

const migrationDir = new URL("../drizzle-system/", import.meta.url);
const migrations = readdirSync(migrationDir).filter((name) => name.endsWith(".sql")).sort().map((name) => readFileSync(new URL(name, migrationDir), "utf8"));

describe("fresh system database", () => {
  it("creates its tables and enforces circle and task invariants", async () => {
    const client = createClient({ url: ":memory:" });
    try {
      await client.execute("PRAGMA foreign_keys = ON");
      for (const migration of migrations) {
        for (const statement of migration.split("--> statement-breakpoint").map((part) => part.trim()).filter(Boolean)) {
          await client.execute(statement);
        }
      }
      const now = new Date().toISOString();
      await client.execute({ sql: "INSERT INTO system_users (id, username, password_hash, full_name, created_at) VALUES (?, ?, ?, ?, ?)", args: ["u1", "secretary", "hash", "Secretary", now] });
      await client.execute({ sql: "INSERT INTO circles (id, kind, title, depth, owner_id, created_at) VALUES (?, ?, ?, ?, ?, ?)", args: ["root", "association", "Association", 1, "u1", now] });
      await expect(client.execute({ sql: "INSERT INTO circles (id, kind, title, depth, owner_id, created_at) VALUES (?, ?, ?, ?, ?, ?)", args: ["root2", "association", "Second", 1, "u1", now] })).rejects.toThrow();
      await expect(client.execute({ sql: "INSERT INTO circles (id, parent_id, kind, title, depth, owner_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)", args: ["deep", "root", "event", "Too deep", 4, "u1", now] })).rejects.toThrow();
      await client.execute({ sql: "INSERT INTO circles (id, parent_id, kind, title, depth, owner_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)", args: ["event", "root", "event", "Event", 2, "u1", now] });
      await expect(client.execute({ sql: "INSERT INTO event_tasks (id, event_id, title, assignee_id, status, created_by_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", args: ["t1", "event", "Task", null, "in_progress", "u1", now, now] })).rejects.toThrow();
      await client.execute({ sql: "INSERT INTO event_tasks (id, event_id, title, assignee_id, status, created_by_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", args: ["t1", "event", "Task", null, "unassigned", "u1", now, now] });
    } finally {
      client.close();
    }
  });
});
