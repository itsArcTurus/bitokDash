import { readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const testDbFile = join(tmpdir(), `bitok-standalone-tasks-${crypto.randomUUID()}.db`);
process.env.SYSTEM_DATABASE_URL = `file:${testDbFile.replaceAll("\\", "/")}`;
const migrationDir = new URL("../drizzle-system/", import.meta.url);

describe("standalone tasks 6-role RBAC", () => {
  let client: (typeof import("../src/db/system-db"))["systemClient"];
  let db: (typeof import("../src/db/system-db"))["systemDb"];
  let schema: typeof import("../src/db/system-schema");
  let structure: typeof import("../src/lib/system-structure");
  let standaloneLib: typeof import("../src/lib/standalone-tasks");

  let bitChallengeId: string;
  let bitMediaId: string;
  let secTaskId: string;
  let headTaskId: string;

  beforeAll(async () => {
    ({ systemClient: client, systemDb: db } = await import("../src/db/system-db"));
    schema = await import("../src/db/system-schema");
    structure = await import("../src/lib/system-structure");
    standaloneLib = await import("../src/lib/standalone-tasks");

    await client.execute("PRAGMA foreign_keys = ON");
    const files = readdirSync(migrationDir)
      .filter((f) => f.endsWith(".sql"))
      .sort();
    for (const file of files) {
      const sqlText = readFileSync(new URL(file, migrationDir), "utf8");
      for (const stmt of sqlText.split("--> statement-breakpoint")) {
        const trimmed = stmt.trim();
        if (trimmed) await client.execute(trimmed);
      }
    }

    const now = new Date().toISOString();
    await db.insert(schema.systemUsers).values(
      [
        { id: "sec", username: "sec", fullName: "دبیر" },
        { id: "head", username: "head", fullName: "هد بیت" },
        { id: "coord", username: "coord", fullName: "کوردینیتور" },
        { id: "mentor", username: "mentor", fullName: "منتور" },
        { id: "member", username: "member", fullName: "عضو بیت" },
        { id: "plain", username: "plain", fullName: "عضو ساده" },
      ].map((u) => ({ ...u, passwordHash: "x", isActive: true, createdAt: now }))
    );

    const { bootstrapAssociation } = await import("../src/db/system-bootstrap");
    const assocId = await bootstrapAssociation({
      secretaryId: "sec",
      headIds: {
        bitmedia: "sec",
        bitchallenge: "head",
        bitlearn: "sec",
        bitroad: "sec",
        bitalk: "sec",
        zerobit: "sec",
      },
    });
    const tree = await structure.getCircleTreeForUser("sec");
    bitChallengeId = tree.find((c) => c.slug === "bitchallenge")!.id;
    bitMediaId = tree.find((c) => c.slug === "bitmedia")!.id;

    await structure.addCircleMember({ actorId: "sec", circleId: assocId, userId: "plain" });
    await structure.addCircleMember({ actorId: "head", circleId: bitChallengeId, userId: "member" });

    secTaskId = await standaloneLib.createStandaloneTask({
      actorId: "sec",
      bitId: null,
      title: "به‌روزرسانی برندبوک انجمن",
      assigneeId: "plain",
    });
    headTaskId = await standaloneLib.createStandaloneTask({
      actorId: "head",
      bitId: bitChallengeId,
      title: "بررسی سرور داوری",
      assigneeId: "member",
    });
  });

  afterAll(async () => {
    client.close();
  });

  it("enforces create, view, edit, assign, complete, and delete permissions across 6 roles", async () => {
    // Non-secretary / non-head cannot create standalone tasks
    for (const actor of ["coord", "mentor", "member", "plain"]) {
      await expect(
        standaloneLib.createStandaloneTask({ actorId: actor, bitId: bitChallengeId, title: "x" })
      ).rejects.toThrow();
    }

    // Bit head cannot create in another bit
    await expect(
      standaloneLib.createStandaloneTask({ actorId: "head", bitId: bitMediaId, title: "x" })
    ).rejects.toThrow();

    // Visibility: sec sees 2, head sees 1, member sees 1 (own), plain sees 1 (own), coord/mentor see 0
    expect(await standaloneLib.listStandaloneTasksForUser("sec")).toHaveLength(2);
    expect(await standaloneLib.listStandaloneTasksForUser("head")).toHaveLength(1);
    expect(await standaloneLib.listStandaloneTasksForUser("member")).toHaveLength(1);
    expect(await standaloneLib.listStandaloneTasksForUser("plain")).toHaveLength(1);
    expect(await standaloneLib.listStandaloneTasksForUser("coord")).toHaveLength(0);
    expect(await standaloneLib.listStandaloneTasksForUser("mentor")).toHaveLength(0);

    // Assignee can pause, resume, and complete own task, but cannot edit/delete
    await standaloneLib.updateStandaloneTask({ actorId: "member", taskId: headTaskId, action: "pause" });
    await standaloneLib.updateStandaloneTask({ actorId: "member", taskId: headTaskId, action: "resume" });
    await expect(
      standaloneLib.updateStandaloneTask({ actorId: "member", taskId: headTaskId, action: "edit", title: "y" })
    ).rejects.toThrow();
    await expect(standaloneLib.deleteStandaloneTask("member", headTaskId)).rejects.toThrow();
    await standaloneLib.updateStandaloneTask({ actorId: "member", taskId: headTaskId, action: "complete" });

    // Secretary can delete
    await standaloneLib.deleteStandaloneTask("sec", secTaskId);
    expect(await standaloneLib.listStandaloneTasksForUser("plain")).toHaveLength(0);
  });
  it("hands bit work to the next assignee and restricts step completion and ordering", async () => {
    const id = await standaloneLib.createStandaloneTask({ actorId: "head", bitId: bitChallengeId, title: "Poster",
      steps: [{ title: "Idea", assigneeId: "member" }, { title: "Design", assigneeId: "head" }] });
    const find = async () => (await standaloneLib.listStandaloneTasksForUser("head")).find(task => task.id === id)!;
    const other = await standaloneLib.createStandaloneTask({ actorId: "head", bitId: bitChallengeId, title: "Another work", steps: [] });
    await expect(standaloneLib.reorderBitWork("member", id, other)).rejects.toThrow();
    await standaloneLib.reorderBitWork("head", id, other);
    const order = (await standaloneLib.listStandaloneTasksForUser("head")).filter(task => task.steps).map(task => task.id);
    expect(order).toEqual([id, other]);
    const initial = await find();
    const [first, next] = initial.steps!;
    await expect(standaloneLib.updateBitSteps("member", id, { complete: next.id })).rejects.toThrow();
    await expect(standaloneLib.updateBitSteps("member", id, { order: [next.id, first.id] })).rejects.toThrow();
    await standaloneLib.updateBitSteps("head", id, { stepId: next.id, requiresId: first.id });
    await expect(standaloneLib.updateBitSteps("head", id, { order: [next.id, first.id] })).rejects.toThrow();
    await expect(standaloneLib.updateBitSteps("member", id, { remove: first.id })).rejects.toThrow();
    await standaloneLib.updateBitSteps("head", id, { stepId: next.id, requiresId: null });
    await standaloneLib.updateBitSteps("head", id, { order: [next.id, first.id] });
    expect((await find()).assigneeId).toBe("head");
    await standaloneLib.updateBitSteps("head", id, { complete: next.id });
    expect((await find()).assigneeId).toBe("member");
    await standaloneLib.updateBitSteps("member", id, { complete: first.id });
    expect((await find()).status).toBe("completed");
  });

  it("adds tasks inside a named collection, stores optional prerequisites and detaches deleted steps", async () => {
    const id = await standaloneLib.createStandaloneTask({ actorId: "head", bitId: bitChallengeId, title: "Welcome pack", steps: [] });
    const find = async () => (await standaloneLib.listStandaloneTasksForUser("head")).find(task => task.id === id)!;
    const add = { title: "Quote", assigneeId: "member" };
    await expect(standaloneLib.updateBitSteps("member", id, { add })).rejects.toThrow();
    await standaloneLib.updateBitSteps("head", id, { add });
    const first = (await find()).steps![0];
    await expect(standaloneLib.updateBitSteps("head", id, { add: { ...add, requiresId: "missing" } })).rejects.toThrow();
    await standaloneLib.updateBitSteps("head", id, { add: { title: "Buy", assigneeId: "head", requiresId: first.id } });
    expect((await find()).steps![1].requiresId).toBe(first.id);
    await standaloneLib.updateBitSteps("head", id, { remove: first.id });
    const remaining = await find();
    expect(remaining.assigneeId).toBe("head");
    expect(remaining.steps).toHaveLength(1);
    expect(remaining.steps![0].requiresId).toBeNull();
    await standaloneLib.updateBitSteps("head", id, { complete: remaining.steps![0].id });
    await standaloneLib.updateBitSteps("head", id, { remove: remaining.steps![0].id });
    expect((await find()).steps).toEqual([]);
  });

  it("updates home and dashboard counts and preserves completion date after removal", async () => {
    const id = await standaloneLib.createStandaloneTask({ actorId: "head", bitId: bitChallengeId, title: "Progress", steps: [
      { title: "One", assigneeId: "member" }, { title: "Two", assigneeId: "head" }, { title: "Three", assigneeId: "head" },
    ] });
    const find = async () => (await standaloneLib.listStandaloneTasksForUser("head")).find(task => task.id === id)!;
    const { expandBitWork } = await import("../src/lib/bit-work-progress");
    const { getHome } = await import("../src/lib/system-home");
    const first = (await find()).steps![0];
    expect((await getHome("member", null)).upcomingTasks.some(t => t.id === id + ":" + first.id)).toBe(true);
    await standaloneLib.updateBitSteps("member", id, { complete: first.id });
    const pending = (await find()).steps!.filter(s => !s.completed);
    expect((await getHome("member", null)).upcomingTasks.some(t => t.workId === id)).toBe(false);
    expect((await getHome("head", null)).upcomingTasks.some(t => t.id === id + ":" + pending[0].id)).toBe(true);
    let expanded = expandBitWork(await find());
    expect(expanded.filter(t => t.status === "completed")).toHaveLength(1);
    expect(expanded).toHaveLength(3);
    expect(expanded[0].completedAt).toBeTruthy();
    await standaloneLib.updateBitSteps("head", id, { remove: pending[1].id });
    expanded = expandBitWork(await find());
    expect(expanded).toHaveLength(2);
    expect(expanded.filter(t => t.status === "completed")).toHaveLength(1);
    await standaloneLib.updateBitSteps("head", id, { complete: pending[0].id });
    const completedAt = (await find()).completedAt;
    await standaloneLib.updateBitSteps("head", id, { remove: first.id });
    expect((await find()).completedAt).toBe(completedAt);
  });

  it("links a private Telegram account, queues new notifications and retries delivery", async () => {
    vi.stubEnv("BITOK_RELAY_URL", "https://relay.test");
    vi.stubEnv("BITOK_RELAY_SECRET", "test-shared-secret");
    vi.stubEnv("TELEGRAM_BOT_USERNAME", "bitok_test_bot");
    vi.stubEnv("TELEGRAM_RECEIVE_MODE", "polling");
    try {
      const { createTelegramLink, telegramStatus, disconnectTelegram, consumeTelegramLink } = await import("../src/lib/telegram/connections");
      const { deliverTelegramNotifications } = await import("../src/lib/telegram/worker");
      const { recordNotification } = await import("../src/lib/system-notifications");
      const link = await createTelegramLink("member");
      const token = new URL(link.url).searchParams.get("start");
      let rateLimited = true;
      let messages = 0;
      vi.stubGlobal("fetch", vi.fn(async (_url, init) => {
        const input = JSON.parse(String(init.body));
        if (input.method === "getUpdates") return Response.json({ok:true,result: input.payload.offset ? [] : [
          {update_id:1,message:{text:"/start " + token,chat:{id:123,type:"private"},from:{id:123}}},
        ]});
        messages++;
        return rateLimited ? Response.json({ok:false,error_code:429,parameters:{retry_after:60}}, {status:429}) : Response.json({ok:true,result:{message_id:4}});
      }));
      await deliverTelegramNotifications();
      expect((await telegramStatus("member")).connected).toBe(true);
      await recordNotification(db, {recipientId:"member",circleId:bitChallengeId,type:"test",title:"A task"});
      await deliverTelegramNotifications();
      expect(messages).toBe(1);
      const pending = await client.execute("SELECT * FROM telegram_deliveries");
      expect(pending.rows[0].delivered_at).toBeNull();
      expect(Number(pending.rows[0].attempts)).toBe(1);
      rateLimited = false;
      await client.execute("UPDATE telegram_deliveries SET next_attempt_at='2000-01-01T00:00:00.000Z'");
      await deliverTelegramNotifications();
      expect(messages).toBe(2);
      expect((await client.execute("SELECT delivered_at FROM telegram_deliveries")).rows[0].delivered_at).toBeTruthy();
      await deliverTelegramNotifications();
      expect(messages).toBe(2);
      await disconnectTelegram("member");
      expect((await telegramStatus("member")).connected).toBe(false);
      const sharedLink = await createTelegramLink("member");
      const sharedToken = new URL(sharedLink.url).searchParams.get("start")!.replace("bitok_", "");
      expect(await consumeTelegramLink(sharedToken, "456")).toBe(true);
      expect(await consumeTelegramLink(sharedToken, "456")).toBe(true);
      expect(await consumeTelegramLink(sharedToken, "789")).toBe(false);
      vi.stubEnv("TELEGRAM_RECEIVE_MODE", "shared");
      vi.mocked(fetch).mockClear();
      await deliverTelegramNotifications();
      expect(vi.mocked(fetch).mock.calls.some(([, init]) => JSON.parse(String(init?.body)).method === "getUpdates")).toBe(false);
      vi.stubEnv("BITOK_TELEGRAM_BRIDGE_SECRET", "s".repeat(48));
      const { POST } = await import("../src/app/api/integrations/telegram/link/route");
      expect((await POST(new Request("https://bitok.test/api/integrations/telegram/link", {method:"POST",body:"{}"}))).status).toBe(401);
      const expiredLink = await createTelegramLink("member");
      const expiredToken = new URL(expiredLink.url).searchParams.get("start")!.replace("bitok_", "");
      await client.execute("UPDATE telegram_connections SET token_expires_at='2000-01-01T00:00:00.000Z'");
      expect(await consumeTelegramLink(expiredToken, "456")).toBe(false);
      await disconnectTelegram("member");
      expect(await consumeTelegramLink(sharedToken, "456")).toBe(false);

    } finally { vi.unstubAllEnvs(); vi.unstubAllGlobals(); }
  });

});
