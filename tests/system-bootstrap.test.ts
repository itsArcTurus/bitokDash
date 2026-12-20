import { readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { normalizeTaskForUi } from "../src/lib/task-normalize";

const testDbFile = join(tmpdir(), `bitok-bootstrap-${crypto.randomUUID()}.db`);
process.env.SYSTEM_DATABASE_URL = `file:${testDbFile.replaceAll("\\", "/")}`;
const migrationDir = new URL("../drizzle-system/", import.meta.url);

vi.mock("next/headers", () => ({
  cookies: async () => ({
    set: vi.fn(),
    get: vi.fn(),
    delete: vi.fn(),
  }),
}));

describe("Official bootstrap & demo removal", () => {
  let client: (typeof import("../src/db/system-db"))["systemClient"];
  let db: (typeof import("../src/db/system-db"))["systemDb"];
  let schema: typeof import("../src/db/system-schema");
  let statusRoute: typeof import("../src/app/api/system/status/route");
  let bootstrapRoute: typeof import("../src/app/api/system/bootstrap/route");

  beforeAll(async () => {
    ({ systemClient: client, systemDb: db } = await import("../src/db/system-db"));
    schema = await import("../src/db/system-schema");
    statusRoute = await import("../src/app/api/system/status/route");
    bootstrapRoute = await import("../src/app/api/system/bootstrap/route");

    await client.execute("PRAGMA foreign_keys = ON");
    for (const name of readdirSync(migrationDir)
      .filter((file) => file.endsWith(".sql"))
      .sort()) {
      const migration = readFileSync(new URL(name, migrationDir), "utf8");
      for (const statement of migration
        .split("--> statement-breakpoint")
        .map((part) => part.trim())
        .filter(Boolean)) {
        await client.execute(statement);
      }
    }
  });

  afterAll(() => {
    client.close();
  });

  it("bootstraps association, initial active term, and 6 bits once, then locks permanently", async () => {
    const beforeRes = await statusRoute.GET();
    const before = await beforeRes.json();
    expect(before.bootstrapped).toBe(false);
    expect(before.userCount).toBe(0);

    const req = new Request("http://localhost/api/system/bootstrap", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        associationTitle: "انجمن علمی کامپیوتر دانشگاه",
        termName: "پاییز ۱۴۰۵",
        secretary: {
          fullName: "علی بخشی",
          username: "alibakhshi",
          password: "StrongPassword123",
        },
        heads: {
          bitmedia: { sameAsSecretary: true },
          bitchallenge: {
            fullName: "زهرا حسینی",
            username: "zhosseini",
            password: "HeadPassword123",
          },
          bitlearn: { sameAsSecretary: true },
          bitroad: { sameAsSecretary: true },
          bitalk: { sameAsSecretary: true },
          zerobit: { sameAsSecretary: true },
        },
      }),
    });

    const res = await bootstrapRoute.POST(req);
    expect(res.status).toBe(201);
    const created = await res.json();
    expect(created.associationId).toBeTruthy();

    const afterRes = await statusRoute.GET();
    const after = await afterRes.json();
    expect(after.bootstrapped).toBe(true);
    expect(after.userCount).toBe(2);

    const termsRows = await db.select().from(schema.systemTerms);
    expect(termsRows).toHaveLength(1);
    expect(termsRows[0].name).toBe("پاییز ۱۴۰۵");
    expect(termsRows[0].isActive).toBe(true);

    const circlesRows = await db.select().from(schema.circles);
    expect(circlesRows).toHaveLength(7); // 1 association + 6 official bits

    // Second call must reject cleanly with 409
    const secondReq = new Request("http://localhost/api/system/bootstrap", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        secretary: {
          fullName: "نفوذی",
          username: "attacker",
          password: "Password123",
        },
        heads: {
          bitmedia: { sameAsSecretary: true },
          bitchallenge: { sameAsSecretary: true },
          bitlearn: { sameAsSecretary: true },
          bitroad: { sameAsSecretary: true },
          bitalk: { sameAsSecretary: true },
          zerobit: { sameAsSecretary: true },
        },
      }),
    });
    const secondRes = await bootstrapRoute.POST(secondReq);
    expect(secondRes.status).toBe(409);
  });

  it("normalizeTaskForUi never injects hardcoded demo identifiers or fake names", () => {
    const t = normalizeTaskForUi({ id: "t-real", title: "تسک واقعی" });
    expect(t.associationId).toBe("");
    expect(t.bitId).toBe("");
    expect(t.assigneeId).toBeNull();
    expect(t.assigneeName).toBeNull();
    expect(t.tags).toEqual([]);
  });
});
