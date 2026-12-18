import { readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, afterAll, describe, expect, it } from "vitest";

const testDbFile = join(tmpdir(), `bitok-system-structure-${crypto.randomUUID()}.db`);
process.env.SYSTEM_DATABASE_URL = `file:${testDbFile.replaceAll("\\", "/")}`;
const migrationDir = new URL("../drizzle-system/", import.meta.url);

describe("circle and role operations", () => {
  let client: (typeof import("../src/db/system-db"))["systemClient"];
  let operations: typeof import("../src/lib/system-structure");
  let rootId: string;
  beforeAll(async () => {
    ({ systemClient: client } = await import("../src/db/system-db"));
    operations = await import("../src/lib/system-structure");
    await client.execute("PRAGMA foreign_keys = ON");
    for (const name of readdirSync(migrationDir).filter((file) => file.endsWith(".sql")).sort()) {
      const migration = readFileSync(new URL(name, migrationDir), "utf8");
      for (const statement of migration.split("--> statement-breakpoint").map((part) => part.trim()).filter(Boolean)) await client.execute(statement);
    }
    const now = new Date().toISOString();
    for (const id of ["secretary", "head", "member", "worker", "outsider"]) {
      await client.execute({ sql: "INSERT INTO system_users (id, username, password_hash, full_name, created_at) VALUES (?, ?, ?, ?, ?)", args: [id, id, "hash", id, now] });
    }
    const { bootstrapAssociation } = await import("../src/db/system-bootstrap");
    rootId = await bootstrapAssociation({ secretaryId: "secretary", headIds: { bitmedia: "head", bitchallenge: "head", bitlearn: "head", bitroad: "head", bitalk: "head", zerobit: "head" } });
  });
  afterAll(async () => { await client?.close(); });

  it("creates a bit, limits owner changes, and scopes role management", async () => {
    const bitId = await operations.createCircle({ actorId: "secretary", parentId: rootId, kind: "bit", title: "NewBit", ownerId: "head" });
    await expect(operations.createCircle({ actorId: "outsider", parentId: rootId, kind: "bit", title: "Wrong", ownerId: "outsider" })).rejects.toThrow();
    await operations.addCircleMember({ actorId: "head", circleId: bitId, userId: "member" });
    await operations.addCircleMember({ actorId: "head", circleId: bitId, userId: "worker" });
    const roleId = await operations.createCircleRole({ actorId: "head", circleId: bitId, title: "Teaching", mentorId: "member" });
    await operations.addRoleMember({ actorId: "member", roleId, userId: "worker" });
    await expect(operations.addRoleMember({ actorId: "member", roleId, userId: "head" })).rejects.toThrow();
    await expect(operations.addRoleMember({ actorId: "outsider", roleId, userId: "outsider" })).rejects.toThrow();
    await operations.replaceCircleOwner({ actorId: "secretary", circleId: bitId, nextOwnerId: "member" });
    const owner = await client.execute({ sql: "SELECT owner_id FROM circles WHERE id = ?", args: [bitId] });
    expect(owner.rows[0].owner_id).toBe("member");
    await expect(operations.replaceCircleOwner({ actorId: "head", circleId: bitId, nextOwnerId: "outsider" })).rejects.toThrow();
  });
});
