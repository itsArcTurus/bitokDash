import { open, unlink } from "node:fs/promises";
import { resolve } from "node:path";
import { createClient } from "@libsql/client";

/** Read a consistent source snapshot and create a new local copy. Never replace an existing file. */
async function main() {
  const sourceUrl = process.env.EXPORT_DATABASE_URL;
  const destination = process.env.EXPORT_SQLITE_PATH;
  if (!sourceUrl || !destination) throw Error("Set EXPORT_DATABASE_URL and EXPORT_SQLITE_PATH.");
  const path = resolve(destination);
  const placeholder = await open(path, "wx", 0o600);
  await placeholder.close();
  const source = createClient({ url: sourceUrl, authToken: process.env.EXPORT_DATABASE_AUTH_TOKEN });
  const target = createClient({ url: "file:" + path });
  const quote = (name: string) => '"' + name.replaceAll('"', '""') + '"';
  let success = false;
  try {
    const snapshot = await source.transaction("read");
    try {
      const objects = await snapshot.execute("SELECT type,name,sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY CASE type WHEN 'table' THEN 0 ELSE 1 END");
      await target.execute("PRAGMA foreign_keys=OFF");
      for (const table of objects.rows.filter(row => row.type === "table")) {
        await target.execute(String(table.sql));
        const rows = await snapshot.execute("SELECT * FROM " + quote(String(table.name)));
        for (let index = 0; index < rows.rows.length; index += 100) {
          await target.batch(rows.rows.slice(index, index + 100).map(row => ({
            sql: "INSERT INTO " + quote(String(table.name)) + "(" + rows.columns.map(quote).join(",") + ") VALUES(" + rows.columns.map(() => "?").join(",") + ")",
            args: rows.columns.map(column => row[column]),
          })), "write");
        }
        const count = await target.execute("SELECT count(*) AS n FROM " + quote(String(table.name)));
        if (Number(count.rows[0].n) !== rows.rows.length) throw Error("Export count mismatch.");
      }
      for (const object of objects.rows.filter(row => row.type !== "table")) await target.execute(String(object.sql));
      if ((await target.execute("PRAGMA foreign_key_check")).rows.length) throw Error("Foreign key verification failed.");
      if ((await target.execute("PRAGMA integrity_check")).rows[0].integrity_check !== "ok") throw Error("Integrity verification failed.");
      success = true;
      console.log("Verified local database copy created. Source database was read only.");
    } finally { snapshot.close(); }
  } finally {
    source.close();
    target.close();
    if (!success) await unlink(path);
  }
}
main().catch(() => { console.error("Database export failed. Check source access and destination path."); process.exitCode = 1; });
