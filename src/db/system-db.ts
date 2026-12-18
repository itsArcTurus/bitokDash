import { createClient as createRemoteClient, type Client } from "@libsql/client/web";
import { drizzle } from "drizzle-orm/libsql/web";
import * as schema from "./system-schema";

class SystemDatabaseConfigError extends Error {}

function openClient(): Client {
  const systemUrl = process.env.SYSTEM_DATABASE_URL?.trim();
  const tursoToken = process.env.TURSO_AUTH_TOKEN?.trim();
  const legacyUrl = process.env.DATABASE_URL?.trim();
  const tursoUrl = process.env.TURSO_DATABASE_URL?.trim() ||
    (tursoToken && legacyUrl?.startsWith("libsql://") ? legacyUrl : undefined);
  const url = systemUrl || tursoUrl || "file:./system.db";
  const authToken = systemUrl ? process.env.SYSTEM_DATABASE_AUTH_TOKEN?.trim() : tursoToken;

  if (url.startsWith("file:")) {
    if (process.env.VERCEL === "1") {
      throw new SystemDatabaseConfigError("Vercel requires a remote SYSTEM_DATABASE_URL or TURSO_DATABASE_URL.");
    }
    // Local development and tests use the native SQLite client.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { createClient } = require("@libsql/client") as typeof import("@libsql/client");
    return createClient({ url });
  }

  if (!authToken && process.env.VERCEL === "1") {
    throw new SystemDatabaseConfigError("The Turso token for the configured database is missing.");
  }
  return createRemoteClient({ url, authToken });
}

let client: Client | undefined;
// Initialize on the first query so builds and public pages do not open a local SQLite file.
export const systemClient = new Proxy({} as Client, {
  get(_, property) {
    const activeClient = client ??= openClient();
    const value = Reflect.get(activeClient, property, activeClient);
    return typeof value === "function" ? value.bind(activeClient) : value;
  },
});
export const systemDb = drizzle({ client: systemClient, schema });

export function logSystemDatabaseError(context: string, error: unknown) {
  let cause = error;
  while (cause instanceof Error) {
    if (cause instanceof SystemDatabaseConfigError) {
      console.error(context, cause.message);
      return;
    }
    if ("code" in cause && typeof cause.code === "string" && /^[A-Z0-9_]+$/.test(cause.code)) {
      console.error(context, cause.code);
      return;
    }
    cause = cause.cause;
  }
  console.error(context, "Database request failed.");
}
