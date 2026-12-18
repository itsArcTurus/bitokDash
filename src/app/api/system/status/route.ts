import { sql } from "drizzle-orm";
import { systemDb } from "@/db/system-db";
import { systemUsers } from "@/db/system-schema";
import { jsonOk } from "@/lib/system-auth";
import { getAssociationRoot } from "@/lib/system-permissions";

export async function GET() {
  const [root, countRows] = await Promise.all([
    getAssociationRoot(),
    systemDb.select({ count: sql<number>`count(*)` }).from(systemUsers),
  ]);

  return jsonOk({
    bootstrapped: Boolean(root),
    association: root ? { id: root.id, title: root.title } : null,
    userCount: Number(countRows[0]?.count ?? 0),
  });
}
