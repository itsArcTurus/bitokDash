import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/db/system-schema.ts",
  out: "./drizzle-system",
  dialect: "sqlite",
  dbCredentials: { url: "file:./system-design-test.db" },
});
