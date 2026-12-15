import { execSync } from "node:child_process";
import { sql } from "drizzle-orm";
import { db } from "./index";
import { users } from "./schema";
import { seedProductionDatabase } from "./seed-production";

async function main() {
  const url = process.env.TURSO_DATABASE_URL;
  const token = process.env.TURSO_AUTH_TOKEN;

  if (!url || !token) {
    console.log(
      "[db:init] TURSO_DATABASE_URL or TURSO_AUTH_TOKEN not set; skipping remote DB init."
    );
    return;
  }

  console.log("[db:init] Pushing Drizzle schema to Turso...");
  execSync("npx drizzle-kit push --force", {
    stdio: "inherit",
    env: process.env,
  });

  const [countRow] = await db
    .select({ count: sql<number>`count(*)` })
    .from(users);
  const existingUsers = Number(countRow?.count ?? 0);

  if (existingUsers > 0) {
    console.log(
      `[db:init] Database already has ${existingUsers} user(s); skipping initial seed.`
    );
    return;
  }

  console.log("[db:init] Empty database detected; running production seed...");
  await seedProductionDatabase(false);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("[db:init] Failed:", err);
    process.exit(1);
  });
