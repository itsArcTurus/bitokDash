import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import * as schema from "./system-schema";

const url = process.env.SYSTEM_DATABASE_URL ?? "file:./system.db";
const authToken = process.env.SYSTEM_DATABASE_AUTH_TOKEN || undefined;
export const systemClient = createClient({ url, authToken });
export const systemDb = drizzle(systemClient, { schema });
