import { readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const testDbFile = join(tmpdir(), `bitok-rbac-all-${crypto.randomUUID()}.db`);
process.env.SYSTEM_DATABASE_URL = `file:${testDbFile.replaceAll("\\", "/")}`;
const migrationDir = new URL("../drizzle-system/", import.meta.url);

describe("Comprehensive 6-role RBAC across all scopes & sibling circles", () => {
  let client: (typeof import("../src/db/system-db"))["systemClient"];
  let db: (typeof import("../src/db/system-db"))["systemDb"];
  let schema: typeof import("../src/db/system-schema");
  let structure: typeof import("../src/lib/system-structure");
  let tasksLib: typeof import("../src/lib/system-tasks");
  let rolesOverviewLib: typeof import("../src/lib/system-roles-overview");
  let meetingsLib: typeof import("../src/lib/system-meetings");
  let standaloneLib: typeof import("../src/lib/standalone-tasks");
  let permsLib: typeof import("../src/lib/system-permissions");

  let assocId: string;
  let bitChallengeId: string;
  let bitMediaId: string;
  let evAlgoAId: string;
  let evAlgoBId: string;
  let evMediaId: string;
  let roleA1Id: string;
  let roleA2Id: string;
  let roleB1Id: string;
  let roleMediaId: string;

  beforeAll(async () => {
    ({ systemClient: client, systemDb: db } = await import("../src/db/system-db"));
    schema = await import("../src/db/system-schema");
    structure = await import("../src/lib/system-structure");
    tasksLib = await import("../src/lib/system-tasks");
    rolesOverviewLib = await import("../src/lib/system-roles-overview");
    meetingsLib = await import("../src/lib/system-meetings");
    standaloneLib = await import("../src/lib/standalone-tasks");
    permsLib = await import("../src/lib/system-permissions");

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
        { id: "u-sec", username: "sec", fullName: "دبیر" },
        { id: "u-head-ch", username: "headch", fullName: "هد چالش" },
        { id: "u-head-md", username: "headmd", fullName: "هد مدیا" },
        { id: "u-coord-a", username: "coorda", fullName: "کوردینیتور الف" },
        { id: "u-coord-b", username: "coordb", fullName: "کوردینیتور ب" },
        { id: "u-mentor-a1", username: "mentora1", fullName: "منتور الف" },
        { id: "u-member-a1", username: "membera1", fullName: "عضو الف" },
        { id: "u-plain", username: "plain", fullName: "عضو ساده" },
      ].map((u) => ({ ...u, passwordHash: "x", isActive: true, createdAt: now }))
    );

    const { bootstrapAssociation } = await import("../src/db/system-bootstrap");
    assocId = await bootstrapAssociation({
      secretaryId: "u-sec",
      headIds: {
        bitmedia: "u-head-md",
        bitchallenge: "u-head-ch",
        bitlearn: "u-sec",
        bitroad: "u-sec",
        bitalk: "u-sec",
        zerobit: "u-sec",
      },
    });
    for (const uid of ["u-coord-a", "u-coord-b", "u-mentor-a1", "u-member-a1", "u-plain"]) {
      await structure.addCircleMember({ actorId: "u-sec", circleId: assocId, userId: uid });
    }

    const tree = await structure.getCircleTreeForUser("u-sec");
    bitChallengeId = tree.find((c) => c.slug === "bitchallenge")!.id;
    bitMediaId = tree.find((c) => c.slug === "bitmedia")!.id;

    // Two sibling events inside BitChallenge + one event inside BitMedia
    evAlgoAId = await structure.createCircle({
      actorId: "u-head-ch",
      parentId: bitChallengeId,
      kind: "event",
      title: "رویداد الف در چالش",
      ownerId: "u-coord-a",
    });
    evAlgoBId = await structure.createCircle({
      actorId: "u-head-ch",
      parentId: bitChallengeId,
      kind: "event",
      title: "رویداد هم‌عرض ب در چالش",
      ownerId: "u-coord-b",
    });
    evMediaId = await structure.createCircle({
      actorId: "u-head-md",
      parentId: bitMediaId,
      kind: "event",
      title: "کمپین رسانه",
      ownerId: "u-head-md",
    });

    await structure.addCircleMember({ actorId: "u-coord-a", circleId: evAlgoAId, userId: "u-mentor-a1" });
    await structure.addCircleMember({ actorId: "u-coord-a", circleId: evAlgoAId, userId: "u-member-a1" });

    roleA1Id = await structure.createCircleRole({
      actorId: "u-coord-a",
      circleId: evAlgoAId,
      title: "طراحی سوالات الف",
      mentorId: "u-mentor-a1",
    });
    roleA2Id = await structure.createCircleRole({
      actorId: "u-coord-a",
      circleId: evAlgoAId,
      title: "اجرایی الف",
    });
    await structure.addRoleMember({ actorId: "u-coord-a", roleId: roleA1Id, userId: "u-member-a1" });

    roleB1Id = await structure.createCircleRole({
      actorId: "u-coord-b",
      circleId: evAlgoBId,
      title: "تیم رویداد هم‌عرض ب",
    });
    roleMediaId = await structure.createCircleRole({
      actorId: "u-head-md",
      circleId: evMediaId,
      title: "تولید محتوای رسانه",
    });

    await tasksLib.createEventTask({
      actorId: "u-coord-a",
      eventId: evAlgoAId,
      roleId: roleA1Id,
      title: "تسک الف",
      assigneeId: "u-member-a1",
    });
    await tasksLib.createEventTask({
      actorId: "u-coord-b",
      eventId: evAlgoBId,
      roleId: roleB1Id,
      title: "تسک رویداد ب",
      assigneeId: "u-coord-b",
    });
    await tasksLib.createEventTask({
      actorId: "u-head-md",
      eventId: evMediaId,
      roleId: roleMediaId,
      title: "تسک رسانه",
      assigneeId: "u-head-md",
    });
  });

  afterAll(async () => {
    client.close();
  });

  it("isolates Event Coordinator strictly to their own Event (never sibling event or other Bits)", async () => {
    // Coordinator A can update roles inside Event A
    await structure.updateCircleRole({
      actorId: "u-coord-a",
      roleId: roleA2Id,
      mentorId: "u-member-a1",
    });

    // Coordinator A CANNOT edit roles or mentors of sibling Event B (same Bit!) or Media Event (other Bit!)
    await expect(
      structure.updateCircleRole({
        actorId: "u-coord-a",
        roleId: roleB1Id,
        mentorId: "u-coord-b",
      })
    ).rejects.toThrow();
    await expect(
      structure.updateCircleRole({
        actorId: "u-coord-a",
        roleId: roleMediaId,
        mentorId: "u-head-md",
      })
    ).rejects.toThrow();
    await expect(
      structure.createCircleRole({
        actorId: "u-coord-a",
        circleId: evAlgoBId,
        title: "غیرمجاز",
      })
    ).rejects.toThrow();
    await expect(
      structure.createCircleRole({
        actorId: "u-coord-a",
        circleId: bitMediaId,
        title: "غیرمجاز",
      })
    ).rejects.toThrow();
    await expect(
      structure.replaceCircleOwner({
        actorId: "u-coord-a",
        circleId: evAlgoAId,
        nextOwnerId: "u-member-a1",
      })
    ).rejects.toThrow();

    // Roles overview for Coordinator A only lists Event A's 2 roles
    const overview = await rolesOverviewLib.getRolesOverviewForUser("u-coord-a");
    expect(overview.roles.every((r) => r.circleId === evAlgoAId)).toBe(true);
    expect(overview.manageableCircles.map((c) => c.id)).toEqual([evAlgoAId]);

    // Visible tasks for Coordinator A never leak Event B or Media Event
    const tasks = await tasksLib.listTasksForUser("u-coord-a");
    expect(tasks.every((t) => t.eventId === evAlgoAId)).toBe(true);

    // Coordinator A CANNOT create association or core_circle meetings, CAN create circle meeting on Event A
    await expect(
      meetingsLib.createMeeting({
        actorId: "u-coord-a",
        title: "جلسه کل انجمن غیرمجاز",
        startsAt: new Date(Date.now() + 86400000).toISOString(),
        audienceType: "association",
        circleId: evAlgoAId,
      })
    ).rejects.toThrow();
    await expect(
      meetingsLib.createMeeting({
        actorId: "u-coord-a",
        title: "جلسه شورا غیرمجاز",
        startsAt: new Date(Date.now() + 86400000).toISOString(),
        audienceType: "core_circle",
        circleId: evAlgoAId,
      })
    ).rejects.toThrow();
    const meetingId = await meetingsLib.createMeeting({
      actorId: "u-coord-a",
      title: "جلسه هماهنگی الف",
      startsAt: new Date(Date.now() + 86400000).toISOString(),
      audienceType: "circle",
      circleId: evAlgoAId,
    });
    expect(meetingId).toBeTruthy();

    // Coordinator A CANNOT create standalone tasks on BitChallenge or BitMedia
    await expect(
      standaloneLib.createStandaloneTask({
        actorId: "u-coord-a",
        bitId: bitChallengeId,
        title: "تسک تکی غیرمجاز",
      })
    ).rejects.toThrow();
  });

  it("enforces Head of Bit, Mentor, Bit Member, and Plain Association Member boundaries", async () => {
    // Bit Head of BitChallenge manages both Event A and Event B, NOT BitMedia
    const headChRoles = await rolesOverviewLib.getRolesOverviewForUser("u-head-ch");
    expect(headChRoles.roles.some((r) => r.circleId === evAlgoAId)).toBe(true);
    expect(headChRoles.roles.some((r) => r.circleId === evAlgoBId)).toBe(true);
    expect(headChRoles.roles.some((r) => r.circleId === evMediaId)).toBe(false);

    // Head can create standalone task in own Bit, NOT other Bit
    const stId = await standaloneLib.createStandaloneTask({
      actorId: "u-head-ch",
      bitId: bitChallengeId,
      title: "تسک تکی چالش",
    });
    expect(stId).toBeTruthy();
    await expect(
      standaloneLib.createStandaloneTask({
        actorId: "u-head-ch",
        bitId: bitMediaId,
        title: "تسک تکی رسانه",
      })
    ).rejects.toThrow();

    // Mentor sees ONLY mentored role, CANNOT create meetings, CANNOT view Media
    const mentorPermsMedia = await permsLib.getCirclePermissions("u-mentor-a1", bitMediaId);
    expect(mentorPermsMedia?.canView).toBe(false);
    await expect(
      meetingsLib.createMeeting({
        actorId: "u-mentor-a1",
        title: "جلسه منتور",
        startsAt: new Date(Date.now() + 86400000).toISOString(),
        audienceType: "custom",
        circleId: evAlgoAId,
        attendeeIds: ["u-member-a1"],
      })
    ).rejects.toThrow();

    // Plain member sees zero event tasks, zero standalone tasks, zero roles
    expect(await tasksLib.listTasksForUser("u-plain")).toHaveLength(0);
    expect(await standaloneLib.listStandaloneTasksForUser("u-plain")).toHaveLength(0);
    expect((await rolesOverviewLib.getRolesOverviewForUser("u-plain")).roles).toHaveLength(0);
  });

  it("restricts Head of Bit replacement strictly to the Secretary", async () => {
    // Head of BitChallenge CANNOT replace Head of BitChallenge or BitMedia
    await expect(
      structure.replaceCircleOwner({
        actorId: "u-head-ch",
        circleId: bitChallengeId,
        nextOwnerId: "u-coord-a",
      })
    ).rejects.toThrow();
    await expect(
      structure.replaceCircleOwner({
        actorId: "u-coord-a",
        circleId: bitChallengeId,
        nextOwnerId: "u-coord-a",
      })
    ).rejects.toThrow();

    // Secretary CAN replace Head of BitMedia and restore it
    await structure.replaceCircleOwner({
      actorId: "u-sec",
      circleId: bitMediaId,
      nextOwnerId: "u-coord-b",
    });
    const mediaDetail = await structure.getCircleDetailForUser("u-sec", bitMediaId);
    expect(mediaDetail.circle.ownerId).toBe("u-coord-b");
    await structure.replaceCircleOwner({
      actorId: "u-sec",
      circleId: bitMediaId,
      nextOwnerId: "u-head-md",
    });
  });
});
