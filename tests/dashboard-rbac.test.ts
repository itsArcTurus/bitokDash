import { readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const testDbFile = join(tmpdir(), `bitok-dashboard-rbac-${crypto.randomUUID()}.db`);
process.env.SYSTEM_DATABASE_URL = `file:${testDbFile.replaceAll("\\", "/")}`;
const migrationDir = new URL("../drizzle-system/", import.meta.url);

describe("Dashboard analytics 6-role classification & links", () => {
  let client: (typeof import("../src/db/system-db"))["systemClient"];
  let db: (typeof import("../src/db/system-db"))["systemDb"];
  let schema: typeof import("../src/db/system-schema");
  let structure: typeof import("../src/lib/system-structure");
  let tasksLib: typeof import("../src/lib/system-tasks");
  let dashboardLib: typeof import("../src/lib/system-dashboard");

  let bitChallengeId: string;
  let bitMediaId: string;
  let evAlgoAId: string;
  let evAlgoBId: string;
  let evMediaId: string;

  beforeAll(async () => {
    ({ systemClient: client, systemDb: db } = await import("../src/db/system-db"));
    schema = await import("../src/db/system-schema");
    structure = await import("../src/lib/system-structure");
    tasksLib = await import("../src/lib/system-tasks");
    dashboardLib = await import("../src/lib/system-dashboard");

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
        { id: "d-sec", username: "dsec", fullName: "دبیر" },
        { id: "d-head", username: "dhead", fullName: "هد چالش" },
        { id: "d-coord-a", username: "dcoorda", fullName: "کوردینیتور الف" },
        { id: "d-coord-b", username: "dcoordb", fullName: "کوردینیتور ب" },
        { id: "d-mentor", username: "dmentor", fullName: "منتور" },
        { id: "d-member", username: "dmember", fullName: "عضو الف" },
        { id: "d-plain", username: "dplain", fullName: "عضو انجمن" },
      ].map((u) => ({ ...u, passwordHash: "x", isActive: true, createdAt: now }))
    );

    const { bootstrapAssociation } = await import("../src/db/system-bootstrap");
    const assocId = await bootstrapAssociation({
      secretaryId: "d-sec",
      headIds: {
        bitmedia: "d-sec",
        bitchallenge: "d-head",
        bitlearn: "d-sec",
        bitroad: "d-sec",
        bitalk: "d-sec",
        zerobit: "d-sec",
      },
    });
    for (const uid of ["d-coord-a", "d-coord-b", "d-mentor", "d-member", "d-plain"]) {
      await structure.addCircleMember({ actorId: "d-sec", circleId: assocId, userId: uid });
    }

    const tree = await structure.getCircleTreeForUser("d-sec");
    bitChallengeId = tree.find((c) => c.slug === "bitchallenge")!.id;
    bitMediaId = tree.find((c) => c.slug === "bitmedia")!.id;

    evAlgoAId = await structure.createCircle({
      actorId: "d-head",
      parentId: bitChallengeId,
      kind: "event",
      title: "رویداد الف",
      ownerId: "d-coord-a",
    });
    evAlgoBId = await structure.createCircle({
      actorId: "d-head",
      parentId: bitChallengeId,
      kind: "event",
      title: "رویداد هم‌عرض ب",
      ownerId: "d-coord-b",
    });
    evMediaId = await structure.createCircle({
      actorId: "d-sec",
      parentId: bitMediaId,
      kind: "event",
      title: "رویداد رسانه",
      ownerId: "d-sec",
    });

    await structure.addCircleMember({ actorId: "d-coord-a", circleId: evAlgoAId, userId: "d-mentor" });
    await structure.addCircleMember({ actorId: "d-coord-a", circleId: evAlgoAId, userId: "d-member" });

    const rMentored = await structure.createCircleRole({
      actorId: "d-coord-a",
      circleId: evAlgoAId,
      title: "طراحی",
      mentorId: "d-mentor",
    });
    const rOther = await structure.createCircleRole({
      actorId: "d-coord-a",
      circleId: evAlgoAId,
      title: "اجرا",
    });
    await structure.addRoleMember({ actorId: "d-coord-a", roleId: rMentored, userId: "d-member" });

    const tMember = await tasksLib.createEventTask({
      actorId: "d-coord-a",
      eventId: evAlgoAId,
      roleId: rMentored,
      title: "تسک منتور و عضو",
      assigneeId: "d-member",
    });
    await tasksLib.createEventTask({
      actorId: "d-coord-a",
      eventId: evAlgoAId,
      roleId: rOther,
      title: "تسک کوردینیتور الف",
      assigneeId: "d-coord-a",
    });
    await tasksLib.createEventTask({
      actorId: "d-coord-b",
      eventId: evAlgoBId,
      title: "تسک رویداد ب",
      assigneeId: "d-coord-b",
    });
    await tasksLib.createEventTask({
      actorId: "d-sec",
      eventId: evMediaId,
      title: "تسک رسانه",
      assigneeId: "d-sec",
    });
    await tasksLib.completeEventTask({ actorId: "d-member", taskId: tMember });
  });

  it("scopes historical examples in both AI prompts for six roles and revokes access on exit", async () => {
    const { buildV2AssistantContext, buildDecomposeContextFromV2Db } = await import("../src/lib/ai/v2-context");
    const { formatAssistantPrompt } = await import("../src/lib/ai/assistant");
    const { buildDecomposePrompts } = await import("../src/lib/ai/prompts");
    const goal = "برای معارفه و HWC تسک پیشنهاد بده";
    const zero = (await structure.getCircleTreeForUser("d-sec")).find(c => c.slug === "zerobit")!.id;
    const membership = { actorId: "d-sec", circleId: zero, userId: "d-member" };
    await structure.addCircleMember(membership);
    async function promptFor(actorId: string) {
      const ctx = await buildV2AssistantContext({ actorId, actorFullName: actorId, messageHint: goal });
      return formatAssistantPrompt(ctx, goal);
    }
    try {
      const cases = [
        ["d-sec", true, true], ["d-head", false, true], ["d-coord-a", false, false],
        ["d-mentor", false, false], ["d-member", true, false], ["d-plain", false, false],
      ] as const;
      for (const [actorId, welcome, hwc] of cases) {
        const prompt = await promptFor(actorId);
        expect(prompt.includes("تیم مخصوص بازی‌ها"), actorId).toBe(welcome);
        expect(prompt.includes("توسعهٔ منطق جاج"), actorId).toBe(hwc);
        for (const [circleId, marker, allowed] of [
          [zero, "تیم مخصوص بازی‌ها", welcome], [evAlgoAId, "توسعهٔ منطق جاج", hwc],
        ] as const) {
          const { context } = await buildDecomposeContextFromV2Db({ actorId, circleId, goal });
          const draft = buildDecomposePrompts(context, goal).prompt;
          expect(draft.includes(marker), actorId).toBe(allowed);
          expect(draft.includes(circleId === zero ? "توسعهٔ منطق جاج" : "تیم مخصوص بازی‌ها")).toBe(false);
        }
      }
    } finally {
      await structure.removeCircleMember(membership);
    }
    expect(await promptFor("d-member")).not.toContain("تیم مخصوص بازی‌ها");
  });

  afterAll(async () => {
    client.close();
  });

  it("keeps bit summaries but scopes dashboard details for heads", async () => {
    const secData = await dashboardLib.getDashboardDataForUser("d-sec");
    const headData = await dashboardLib.getDashboardDataForUser("d-head");

    expect(secData.roleView).toBe("secretary");
    expect(headData.roleView).toBe("head_of_bit");

    expect(secData.kpis.total).toBe(4);
    expect(headData.kpis.total).toBe(3);
    expect(headData.kpis.completed).toBe(1);
    expect(headData.bitNetwork?.nodes.length).toBe(6);
    expect(headData.bitHealth.length).toBe(6);
    expect(headData.events.map((e) => e.tagId).sort()).toEqual(
      secData.events.map((e) => e.tagId).filter(id => id !== evMediaId).sort()
    );
    expect(JSON.stringify(headData)).not.toContain("تسک رسانه");
    expect(headData.workload?.scope).toBe("association");
    expect(headData.powerBi.level0.length).toBe(secData.powerBi.level0.length);

    // Check Head's link safety for non-accessible external Bit/Event vs own Bit/Event
    const headBitMediaNode = headData.bitNetwork?.nodes.find((n) => n.id === bitMediaId);
    const headBitChNode = headData.bitNetwork?.nodes.find((n) => n.id === bitChallengeId);
    expect(headBitChNode?.href).toBe("/bits/bitchallenge");
    expect(headBitMediaNode?.href).toBe("/bits");
  });

  it("strictly isolates Coordinator, Mentor, Bit Member, and Plain Association Member", async () => {
    // Coordinator A: sees ONLY Event A (2 tasks), NO BitNetwork, NO sibling Event B or BitMedia
    const coord = await dashboardLib.getDashboardDataForUser("d-coord-a");
    expect(coord.roleView).toBe("coordinator");
    expect(coord.kpis.total).toBe(2);
    expect(coord.bitNetwork).toBeNull();
    expect(coord.bitHealth).toEqual([]);
    expect(coord.events.map((e) => e.tagId)).toEqual([evAlgoAId]);
    expect(coord.workload?.scope).toBe("event");
    expect(
      await dashboardLib.getDashboardDrilldownTasks("d-coord-a", {
        kind: "tag",
        value: evAlgoBId,
      })
    ).toHaveLength(0);

    // Mentor: sees ONLY mentored role task (1 task), NO BitNetwork
    const mentor = await dashboardLib.getDashboardDataForUser("d-mentor");
    expect(mentor.roleView).toBe("mentor");
    expect(mentor.kpis.total).toBe(1);
    expect(mentor.bitNetwork).toBeNull();
    expect(mentor.events.map((e) => e.tagId)).toEqual([evAlgoAId]);
    expect(mentor.workload?.scope).toBe("mentor");

    // Bit Member: sees ONLY personal tasks, NO managerial charts (workload=null, bottlenecks empty, bitNetwork=null)
    const member = await dashboardLib.getDashboardDataForUser("d-member");
    expect(member.roleView).toBe("bit_member");
    expect(member.kpis.total).toBe(1);
    expect(member.kpis.completed).toBe(1);
    expect(member.workload).toBeNull();
    expect(member.bottlenecks.breakdown).toEqual([]);
    expect(member.bitNetwork).toBeNull();

    // Plain Association Member: sees publicOverview only, zero operational metrics or charts
    const plain = await dashboardLib.getDashboardDataForUser("d-plain");
    expect(plain.roleView).toBe("association_member");
    expect(plain.publicOverview).not.toBeNull();
    expect(plain.publicOverview?.bitDirectory.length).toBe(6);
    expect(plain.kpis.total).toBe(0);
    expect(plain.workload).toBeNull();
    expect(plain.bitNetwork).toBeNull();
    expect(plain.events).toEqual([]);
    expect(plain.velocity).toEqual([]);
    expect(plain.heatmap).toEqual([]);
    expect(
      await dashboardLib.getDashboardDrilldownTasks("d-plain", { kind: "open" })
    ).toHaveLength(0);
  });
});
