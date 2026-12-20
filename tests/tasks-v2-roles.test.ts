import { readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const testDbFile = join(tmpdir(), `bitok-tasks-v2-roles-${crypto.randomUUID()}.db`);
process.env.SYSTEM_DATABASE_URL = `file:${testDbFile.replaceAll("\\", "/")}`;
const migrationDir = new URL("../drizzle-system/", import.meta.url);

describe("/tasks v2 6-role RBAC & lifecycle rules", () => {
  let client: (typeof import("../src/db/system-db"))["systemClient"];
  let db: (typeof import("../src/db/system-db"))["systemDb"];
  let schema: typeof import("../src/db/system-schema");
  let structure: typeof import("../src/lib/system-structure");
  let tasksLib: typeof import("../src/lib/system-tasks");
  let collabsLib: typeof import("../src/lib/system-collaborations");

  let assocId: string;
  let bitChallengeId: string;
  let bitMediaId: string;
  let evAlgoId: string;
  let roleQuestionsId: string;
  let taskMainId: string;

  beforeAll(async () => {
    ({ systemClient: client, systemDb: db } = await import("../src/db/system-db"));
    schema = await import("../src/db/system-schema");
    structure = await import("../src/lib/system-structure");
    tasksLib = await import("../src/lib/system-tasks");
    collabsLib = await import("../src/lib/system-collaborations");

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
        { id: "sec", username: "sec", fullName: "دبیر کل" },
        { id: "head", username: "head", fullName: "هد بیت" },
        { id: "coord", username: "coord", fullName: "کوردینیتور" },
        { id: "mentor", username: "mentor", fullName: "منتور" },
        { id: "member", username: "member", fullName: "عضو بیت" },
        { id: "plain", username: "plain", fullName: "عضو ساده انجمن" },
        { id: "mediahead", username: "mediahead", fullName: "هد رسانه" },
      ].map((u) => ({ ...u, passwordHash: "x", isActive: true, createdAt: now }))
    );

    const { bootstrapAssociation } = await import("../src/db/system-bootstrap");
    assocId = await bootstrapAssociation({
      secretaryId: "sec",
      headIds: {
        bitmedia: "mediahead",
        bitchallenge: "head",
        bitlearn: "sec",
        bitroad: "sec",
        bitalk: "sec",
        zerobit: "sec",
      },
    });
    await structure.addCircleMember({ actorId: "sec", circleId: assocId, userId: "plain" });
    await structure.addCircleMember({ actorId: "sec", circleId: assocId, userId: "coord" });
    await structure.addCircleMember({ actorId: "sec", circleId: assocId, userId: "mentor" });
    await structure.addCircleMember({ actorId: "sec", circleId: assocId, userId: "member" });

    const tree = await structure.getCircleTreeForUser("sec");
    bitChallengeId = tree.find((c) => c.slug === "bitchallenge")!.id;
    bitMediaId = tree.find((c) => c.slug === "bitmedia")!.id;

    evAlgoId = await structure.createCircle({
      actorId: "head",
      parentId: bitChallengeId,
      kind: "event",
      title: "مسابقه الگوریتم پاییزه ۱۴۰۵",
      ownerId: "coord",
    });
    await structure.addCircleMember({ actorId: "coord", circleId: evAlgoId, userId: "mentor" });
    await structure.addCircleMember({ actorId: "coord", circleId: evAlgoId, userId: "member" });

    roleQuestionsId = await structure.createCircleRole({
      actorId: "coord",
      circleId: evAlgoId,
      title: "طراحی سوالات",
      mentorId: "mentor",
    });
    await structure.addRoleMember({ actorId: "coord", roleId: roleQuestionsId, userId: "member" });

    await collabsLib.createCollaboration({
      actorId: "head",
      eventId: evAlgoId,
      requestingBitId: bitChallengeId,
      providingBitId: bitMediaId,
      mode: "outsourcing",
      representativeId: "coord",
      description: "ساخت تیزر و پوستر",
    });

    taskMainId = await tasksLib.createEventTask({
      actorId: "coord",
      eventId: evAlgoId,
      roleId: roleQuestionsId,
      title: "طراحی ۵ سوال الگوریتمی",
      assigneeId: "member",
    });
  });

  afterAll(async () => {
    client.close();
  });

  it("enforces 6-role visibility for events and tasks including roleTitle", async () => {
    // Plain association member sees 0 events and 0 tasks
    const plainCircles = await structure.getCircleTreeForUser("plain");
    const plainEvents = plainCircles.filter((c) => c.kind === "event" || c.kind === "workgroup");
    expect(plainEvents).toHaveLength(0);
    expect(await tasksLib.listTasksForUser("plain")).toHaveLength(0);

    // Bit member sees the event and their assigned task with roleTitle
    const memberTasks = await tasksLib.listTasksForUser("member");
    expect(memberTasks).toHaveLength(1);
    expect(memberTasks[0].roleTitle).toBe("طراحی سوالات");

    // Mentor sees tasks in their mentored role and can create a subtask in it
    const mentorTasks = await tasksLib.listTasksForUser("mentor");
    expect(mentorTasks).toHaveLength(1);
    const subId = await tasksLib.createEventTask({
      actorId: "mentor",
      eventId: evAlgoId,
      parentTaskId: taskMainId,
      roleId: roleQuestionsId,
      title: "تست‌کیس مرزی",
      assigneeId: "member",
    });
    expect(subId).toBeTruthy();

    // Secretary, Bit Head, Coordinator all see the event & tasks
    for (const actor of ["sec", "head", "coord"]) {
      const list = await tasksLib.listTasksForUser(actor);
      expect(list.length).toBeGreaterThanOrEqual(2);
    }
  });

  it("rolls back all proposed tasks and rejects out-of-role replacements", async () => {
    const before = await tasksLib.listTasksForUser("coord");
    await expect(tasksLib.taskTransaction(async () => {
      for (const assigneeId of ["member", "plain"]) {
        await tasksLib.createEventTask({ actorId:"coord", eventId:evAlgoId, title:"proposal", assigneeId });
      }
    })).rejects.toThrow();
    expect(await tasksLib.listTasksForUser("coord")).toEqual(before);
    await expect(tasksLib.assignEventTask({actorId:"mentor", taskId:taskMainId, assigneeId:"coord"})).rejects.toThrow();
  });

  it("keeps execution status unchanged on pause request and locks tasks when event completes", async () => {
    // Member submits pause request -> task stays in_progress
    await tasksLib.submitTaskRequest({
      actorId: "member",
      taskId: taskMainId,
      kind: "pause",
      reason: "تداخل امتحان",
    });
    const tasksAfterReq = await tasksLib.listTasksForUser("member");
    const mainTask = tasksAfterReq.find((t) => t.id === taskMainId)!;
    expect(mainTask.status).toBe("in_progress");

    // Complete event -> blocks creating new tasks inside it
    await structure.completeEvent({ actorId: "coord", circleId: evAlgoId });
    await expect(
      tasksLib.createEventTask({
        actorId: "coord",
        eventId: evAlgoId,
        title: "تسک بعد از بسته‌شدن",
      })
    ).rejects.toThrow();
  });
});
