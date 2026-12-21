import { readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const testDbFile = join(tmpdir(), `bitok-roles-overview-${crypto.randomUUID()}.db`);
process.env.SYSTEM_DATABASE_URL = `file:${testDbFile.replaceAll("\\", "/")}`;
const migrationDir = new URL("../drizzle-system/", import.meta.url);

describe("roles & mentors overview 6-role RBAC and scoped workload", () => {
  let client: (typeof import("../src/db/system-db"))["systemClient"];
  let db: (typeof import("../src/db/system-db"))["systemDb"];
  let schema: typeof import("../src/db/system-schema");
  let structure: typeof import("../src/lib/system-structure");
  let tasksLib: typeof import("../src/lib/system-tasks");
  let rolesOverviewLib: typeof import("../src/lib/system-roles-overview");

  beforeAll(async () => {
    ({ systemClient: client, systemDb: db } = await import("../src/db/system-db"));
    schema = await import("../src/db/system-schema");
    structure = await import("../src/lib/system-structure");
    tasksLib = await import("../src/lib/system-tasks");
    rolesOverviewLib = await import("../src/lib/system-roles-overview");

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
        { id: "member", username: "member", fullName: "عضو نقش" },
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
    const bitChallenge = tree.find((c) => c.slug === "bitchallenge")!;

    await structure.addCircleMember({ actorId: "sec", circleId: assocId, userId: "plain" });
    const evId = await structure.createCircle({
      actorId: "head",
      parentId: bitChallenge.id,
      kind: "event",
      title: "مسابقه الگوریتم",
      ownerId: "coord",
    });
    await structure.addCircleMember({ actorId: "coord", circleId: evId, userId: "mentor" });
    await structure.addCircleMember({ actorId: "coord", circleId: evId, userId: "member" });

    const r1 = await structure.createCircleRole({
      actorId: "coord",
      circleId: evId,
      title: "طراحی سوالات",
      mentorId: "mentor",
    });
    await structure.createCircleRole({
      actorId: "coord",
      circleId: evId,
      title: "زیرساخت",
    });
    await structure.addRoleMember({ actorId: "coord", roleId: r1, userId: "member" });

    await tasksLib.createEventTask({
      actorId: "coord",
      eventId: evId,
      roleId: r1,
      title: "سوال گراف",
      assigneeId: "member",
    });
  });

  afterAll(async () => {
    client.close();
  });

  it("scopes roles and teamWorkload properly across all 6 roles", async () => {
    // Secretary, Head, Coordinator see both roles and teamWorkload
    for (const actor of ["sec", "head", "coord"]) {
      const res = await rolesOverviewLib.getRolesOverviewForUser(actor);
      expect(res.roles).toHaveLength(2);
      expect(res.teamWorkload.length).toBeGreaterThan(0);
      expect(res.manageableCircles.length).toBeGreaterThan(0);
    }

    // Mentor sees only their mentored role (طراحی سوالات) and workload of its members
    const mentorRes = await rolesOverviewLib.getRolesOverviewForUser("mentor");
    expect(mentorRes.roles).toHaveLength(1);
    expect(mentorRes.roles[0].isMyMentoredRole).toBe(true);
    expect(mentorRes.roles[0].canManageCircle).toBe(false);
    expect(mentorRes.teamWorkload.some((w) => w.userId === "member")).toBe(true);
    expect(mentorRes.manageableCircles.map(c => c.id)).toEqual([mentorRes.roles[0].circleId]);
    const circleId = mentorRes.roles[0].circleId;
    const teamId = await structure.createCircleRole({ actorId: "mentor", circleId, title: "تیم بازی", mentorId: "mentor" });
    await expect(structure.createCircleRole({ actorId: "member", circleId, title: "تیم غیرمجاز", mentorId: "member" })).rejects.toThrow();
    await expect(structure.createCircleRole({ actorId: "mentor", circleId, title: "تیم", mentorId: "member" })).rejects.toThrow();
    await structure.addRoleMember({ actorId: "mentor", roleId: teamId, userId: "member" });
    const taskId = await tasksLib.createEventTask({ actorId: "mentor", eventId: circleId, roleId: teamId, title: "تمرین", assigneeId: "member" });
    const tasks = await tasksLib.listTasksForUser("coord", {eventId: circleId});
    expect(tasks.find(t => t.id === taskId)?.roleId).toBe(teamId);

    // Mentor CANNOT change the mentor of any role (not even their own)
    await expect(
      structure.updateCircleRole({
        actorId: "mentor",
        roleId: mentorRes.roles[0].id,
        mentorId: "member",
      })
    ).rejects.toThrow();

    // Role member sees only their own role, and NO teamWorkload of others
    const memberRes = await rolesOverviewLib.getRolesOverviewForUser("member");
    expect(memberRes.roles).toHaveLength(2);
    expect(memberRes.roles[0].isMyMemberRole).toBe(true);
    expect(memberRes.teamWorkload).toHaveLength(0);

    // Plain association member sees 0 roles and 0 workload
    const plainRes = await rolesOverviewLib.getRolesOverviewForUser("plain");
    expect(plainRes.roles).toHaveLength(0);
    expect(plainRes.teamWorkload).toHaveLength(0);
  });
});
