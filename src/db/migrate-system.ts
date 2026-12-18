import { createHash } from "node:crypto";
import { loadEnvConfig } from "@next/env";
import { migrate } from "drizzle-orm/libsql/migrator";
import { readMigrationFiles } from "drizzle-orm/migrator";

async function main() {
  loadEnvConfig(process.cwd(), false, { info() {}, error() {} });
  if (!process.env.SYSTEM_DATABASE_URL?.trim()) {
    throw new Error("Set SYSTEM_DATABASE_URL explicitly before migrating.");
  }
  const { systemDb, systemClient } = await import("./system-db");
  const config = {
    migrationsFolder: "./drizzle-system",
    migrationsTable: "__bitok_system_migrations",
  };
  try {
    const tables = (
      await systemClient.execute(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'",
      )
    ).rows.map((r) => r.name);
    if (tables.length && !tables.includes(config.migrationsTable)) {
      throw new Error(
        "Untracked database. Verify the existing schema and backup before baselining.",
      );
    }
    const migrations = readMigrationFiles(config);
    const history = async () =>
      (
        await systemClient.execute(
          "SELECT hash, created_at FROM __bitok_system_migrations ORDER BY created_at",
        )
      ).rows;
    const applied = tables.length ? await history() : [];
    if (
      applied.some((row, i) => {
        const file = migrations[i];
        if (!file || file.folderMillis !== Number(row.created_at)) return true;
        const sql = file.sql
          .join("--> statement-breakpoint")
          .replace(/\r\n/g, "\n");
        return ![sql, sql.replace(/\n/g, "\r\n")].some(
          (text) =>
            createHash("sha256").update(text).digest("hex") === row.hash,
        );
      })
    ) {
      throw new Error("Migration history mismatch.");
    }
    if (applied.length < migrations.length) await migrate(systemDb, config);
    if (
      (await history()).length !== migrations.length ||
      (await systemClient.execute("PRAGMA foreign_key_check")).rows.length
    ) {
      throw new Error("Database verification failed.");
    }
    await systemClient.execute(
      "SELECT term_id, duration_days, deleted_at FROM circles JOIN event_tasks ON event_tasks.event_id=circles.id LIMIT 0",
    );
    console.log(
      `Verified ${migrations.length} system migrations. Applied ${migrations.length - applied.length}.`,
    );
  } finally {
    systemClient.close();
  }
}
main().catch((err) => {
  console.error(
    "Migration failed:",
    String(err.message).replace(/(?:libsql|https?):\/\/\S+/g, "[remote]"),
  );
  process.exitCode = 1;
});
