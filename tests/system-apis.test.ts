import { readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";

const testDbFile = join(tmpdir(), `bitok-system-apis-${crypto.randomUUID()}.db`);
process.env.SYSTEM_DATABASE_URL = `file:${testDbFile.replaceAll("\\", "/")}`;
const migrationDir = new URL("../drizzle-system/", import.meta.url);

describe("v2 Bitok system services & API rules (Bitok v1.1)", () => {
  let client: (typeof import("../src/db/system-db"))["systemClient"];
  let db: (typeof import("../src/db/system-db"))["systemDb"];
  let schema: typeof import("../src/db/system-schema");
  let structure: typeof import("../src/lib/system-structure");
  let tasksLib: typeof import("../src/lib/system-tasks");
  let collabsLib: typeof import("../src/lib/system-collaborations");
  let notifLib: typeof import("../src/lib/system-notifications");
  let meetingsLib: typeof import("../src/lib/system-meetings");
  let messagesLib: typeof import("../src/lib/system-messages");
  let v2Ai: typeof import("../src/lib/ai/v2-context");
  let rootId: string;

  beforeAll(async () => {
    ({ systemClient: client, systemDb: db } = await import("../src/db/system-db"));
    schema = await import("../src/db/system-schema");
    structure = await import("../src/lib/system-structure");
    tasksLib = await import("../src/lib/system-tasks");
    collabsLib = await import("../src/lib/system-collaborations");
    notifLib = await import("../src/lib/system-notifications");
    meetingsLib = await import("../src/lib/system-meetings");
    messagesLib = await import("../src/lib/system-messages");
    v2Ai = await import("../src/lib/ai/v2-context");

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

    const now = new Date().toISOString();
    for (const u of [
      { id: "sec", name: "دبیر" },
      { id: "head-zero", name: "هد زیروبیت" },
      { id: "head-media", name: "هد رسانه" },
      { id: "coord-1", name: "کوردینیتور ۱" },
      { id: "mentor-1", name: "منتور ۱" },
      { id: "member-1", name: "عضو ۱" },
      { id: "member-2", name: "عضو ۲" },
      { id: "media-member", name: "عضو رسانه" },
    ]) {
      await client.execute({
        sql: "INSERT INTO system_users (id, username, password_hash, full_name, created_at) VALUES (?, ?, ?, ?, ?)",
        args: [u.id, u.id, "hash", u.name, now],
      });
    }

    const { bootstrapAssociation } = await import("../src/db/system-bootstrap");
    rootId = await bootstrapAssociation({
      secretaryId: "sec",
      headIds: {
        bitmedia: "head-media",
        bitchallenge: "head-zero",
        bitlearn: "head-zero",
        bitroad: "head-zero",
        bitalk: "head-zero",
        zerobit: "head-zero",
      },
    });
  });

  afterAll(async () => {
    await client?.close();
  });

  it("enforces event-only tasks, nearest reviewer routing, pause/withdrawal decisions, and owner-only cancellation", async () => {
    const allCircles = await db.select().from(schema.circles);
    const zeroBit = allCircles.find((c) => c.slug === "zerobit")!;

    // Cannot create task directly on association or bit
    await expect(
      tasksLib.createEventTask({
        actorId: "sec",
        eventId: rootId,
        title: "تسک مستقل",
      })
    ).rejects.toThrow();
    await expect(
      tasksLib.createEventTask({
        actorId: "head-zero",
        eventId: zeroBit.id,
        title: "تسک روی بیت",
      })
    ).rejects.toThrow();

    // Create Bit Event under ZeroBit
    const eventId = await structure.createCircle({
      actorId: "head-zero",
      parentId: zeroBit.id,
      kind: "event",
      title: "مراسم معارفه",
      ownerId: "coord-1",
    });
    await structure.addCircleMember({ actorId: "coord-1", circleId: eventId, userId: "mentor-1" });
    await structure.addCircleMember({ actorId: "coord-1", circleId: eventId, userId: "member-1" });
    await structure.addCircleMember({ actorId: "coord-1", circleId: eventId, userId: "member-2" });

    const roleId = await structure.createCircleRole({
      actorId: "coord-1",
      circleId: eventId,
      title: "تیم محتوا",
      mentorId: "mentor-1",
    });
    await structure.addRoleMember({ actorId: "mentor-1", roleId, userId: "member-1" });
    await structure.addRoleMember({ actorId: "mentor-1", roleId, userId: "member-2" });

    // Create task with mentor role & assignee
    const taskId = await tasksLib.createEventTask({
      actorId: "coord-1",
      eventId,
      roleId,
      title: "آماده‌سازی اسلایدها",
      assigneeId: "member-1",
    });

    // Subtask creation
    const subId = await tasksLib.createEventTask({
      actorId: "mentor-1",
      eventId,
      parentTaskId: taskId,
      roleId,
      title: "طراحی کاور",
      assigneeId: "member-1",
    });
    expect(subId).toBeTruthy();

    for(const [actor,count] of Object.entries({"sec":2,"head-zero":2,"coord-1":2,"mentor-1":2,"member-1":2,"member-2":0})){
      expect(await tasksLib.listTasksForUser(actor,{eventId})).toHaveLength(count)
    }
    await expect(tasksLib.listTasksForUser("head-media",{eventId})).rejects.toThrow()
    await expect(tasksLib.cancelEventTask({ actorId: "mentor-1", taskId })).rejects.toThrow()
    // Regular member cannot cancel task (§7.6)
    await expect(
      tasksLib.cancelEventTask({ actorId: "member-1", taskId })
    ).rejects.toThrow();

    // Submit pause request -> status MUST remain in_progress until reviewed (§7.7)
    const reqId = await tasksLib.submitTaskRequest({
      actorId: "member-1",
      taskId,
      kind: "pause",
      reason: "تداخل امتحانات",
    });
    const [afterReqTask] = await db
      .select()
      .from(schema.eventTasks)
      .where(eq(schema.eventTasks.id, taskId));
    expect(afterReqTask.status).toBe("in_progress");

    const [reqRow] = await db
      .select()
      .from(schema.taskRequests)
      .where(eq(schema.taskRequests.id, reqId));
    // Nearest reviewer is the role's mentor!
    expect(reqRow.reviewerId).toBe("mentor-1");

    for (const actorId of ["member-1", "coord-1", "head-zero", "sec"]) {
      await expect(tasksLib.resolveTaskRequest({
        actorId, requestId: reqId, decision: "approved",
      })).rejects.toThrow("فقط مسئول مستقیم");
    }
    await expect(tasksLib.resolveTaskRequest({
      actorId: "mentor-1", requestId: reqId, decision: "reassigned", newAssigneeId: "coord-1",
    })).rejects.toThrow("نقش مشابه");

    // Approve pause -> task moves to paused
    await tasksLib.resolveTaskRequest({
      actorId: "mentor-1",
      requestId: reqId,
      decision: "approved",
      decisionNote: "موافقت شد",
    });
    const [pausedTask] = await db
      .select()
      .from(schema.eventTasks)
      .where(eq(schema.eventTasks.id, taskId));
    expect(pausedTask.status).toBe("paused");
    expect(pausedTask.assigneeId).toBe("member-1");
    await expect(tasksLib.resolveTaskRequest({
      actorId: "mentor-1", requestId: reqId, decision: "rejected",
    })).rejects.toThrow("قبلاً");

    // Resume and test withdrawal + reassignment
    await tasksLib.resumeEventTask({ actorId: "mentor-1", taskId });
    const withdrawId = await tasksLib.submitTaskRequest({
      actorId: "member-1",
      taskId,
      kind: "withdrawal",
      reason: "انصراف از ادامه",
    });
    await tasksLib.resolveTaskRequest({
      actorId: "mentor-1",
      requestId: withdrawId,
      decision: "reassigned",
      newAssigneeId: "member-2",
    });
    const [reassignedTask] = await db
      .select()
      .from(schema.eventTasks)
      .where(eq(schema.eventTasks.id, taskId));
    expect(reassignedTask.assigneeId).toBe("member-2");
    expect(reassignedTask.status).toBe("in_progress");

    // Member exit unassigns tasks and notifies nearest owner immediately (§7.8)
    const exitRes = await structure.removeCircleMember({
      actorId: "coord-1",
      circleId: eventId,
      userId: "member-2",
    });
    expect(exitRes.unassignedTaskCount).toBe(1);
    const [unassignedTask] = await db
      .select()
      .from(schema.eventTasks)
      .where(eq(schema.eventTasks.id, taskId));
    expect(unassignedTask.status).toBe("unassigned");
    expect(unassignedTask.assigneeId).toBeNull();

    const mentorNotifs = await notifLib.listNotificationsForUser("mentor-1");
    expect(
      mentorNotifs.some((n) => n.type === "task_unassigned_member_exit")
    ).toBe(true);

    // Owner exit without successor is rejected; with successor works
    await expect(
      structure.removeCircleMember({
        actorId: "head-zero",
        circleId: eventId,
        userId: "coord-1",
      })
    ).rejects.toThrow();

    // Event lifecycle: complete & archive preserves data, prevents archiving Bit
    await expect(
      structure.archiveEvent({ actorId: "sec", circleId: zeroBit.id })
    ).rejects.toThrow();
    await structure.completeEvent({ actorId: "coord-1", circleId: eventId });
    await structure.archiveEvent({ actorId: "coord-1", circleId: eventId });

    const detail = await structure.getCircleDetailForUser("sec", eventId);
    expect(detail.circle.status).toBe("archived");
    expect(detail.tasks.length).toBeGreaterThanOrEqual(2);
  });

  it("handles BitMedia collaborations without changing membership and enforces scoped notifications & audit", async () => {
    const allCircles = await db.select().from(schema.circles);
    const zeroBit = allCircles.find((c) => c.slug === "zerobit")!;
    const bitMedia = allCircles.find((c) => c.slug === "bitmedia")!;

    await structure.addCircleMember({
      actorId: "head-media",
      circleId: bitMedia.id,
      userId: "media-member",
    });

    const collabEventId = await structure.createCircle({
      actorId: "head-zero",
      parentId: zeroBit.id,
      kind: "event",
      title: "دفترچه ورودی‌ها",
      ownerId: "coord-1",
    });
    await structure.addCircleMember({
      actorId: "coord-1",
      circleId: collabEventId,
      userId: "member-1",
    });

    await collabsLib.createCollaboration({
      actorId: "coord-1",
      eventId: collabEventId,
      requestingBitId: zeroBit.id,
      providingBitId: bitMedia.id,
      mode: "mentorship",
      representativeId: "member-1",
      description: "مشاوره صفحه‌آرایی دفترچه",
    });

    // Verify member-1 was NOT added to BitMedia (§9.4)
    const mediaMembers = await db
      .select()
      .from(schema.circleMemberships)
      .where(eq(schema.circleMemberships.circleId, bitMedia.id));
    expect(mediaMembers.some((m) => m.userId === "member-1")).toBe(false);

    // Scoped notification: ZeroBit head cannot send notification inside BitMedia (§11)
    await expect(
      notifLib.sendCircleNotification({
        actorId: "head-zero",
        circleId: bitMedia.id,
        title: "پیام غیرمجاز",
      })
    ).rejects.toThrow();

    // Coordinator can send inside their event, reaching member-1 but not media-member
    const sent = await notifLib.sendCircleNotification({
      actorId: "coord-1",
      circleId: collabEventId,
      title: "جلسه هماهنگی دفترچه",
      body: "فردا ساعت ۱۲",
    });
    expect(sent.sentCount).toBe(1);

    // Audit access: Secretary can view ZeroBit audit; BitMedia head cannot (§12)
    const auditLogs = await notifLib.getCircleAuditLogs({
      actorId: "sec",
      circleId: zeroBit.id,
      includeDescendants: true,
    });
    expect(auditLogs.length).toBeGreaterThan(0);
    await expect(
      notifLib.getCircleAuditLogs({
        actorId: "head-media",
        circleId: zeroBit.id,
      })
    ).rejects.toThrow();

    // V2 AI Context builder scopes members properly for Coordinator vs Secretary
    const coordAiCtx = await v2Ai.buildDecomposeContextFromV2Db({
      actorId: "coord-1",
      circleId: collabEventId,
    });
    expect(coordAiCtx.isSecretary).toBe(false);
    expect(
      coordAiCtx.context.members.some((m) => m.id === "media-member")
    ).toBe(false);

    const secAiCtx = await v2Ai.buildDecomposeContextFromV2Db({
      actorId: "sec",
      circleId: collabEventId,
    });
    expect(secAiCtx.isSecretary).toBe(true);
    expect(
      secAiCtx.context.members.some((m) => m.id === "media-member")
    ).toBe(true);
  });

  it("supports circle meetings (with RSVP/notifications) and direct messages between active users", async () => {
    const startsAt = new Date(Date.now() + 86400000).toISOString();
    const meetingId = await meetingsLib.createMeeting({
      actorId: "sec",
      title: "جلسه هفتگی شورا",
      location: "اتاق انجمن",
      startsAt,
      durationMinutes: 90,
      audienceType: "core_circle",
      circleId: rootId,
    });
    expect(meetingId).toBeTruthy();

    await meetingsLib.updateOrRsvpMeeting({
      actorId: "head-zero",
      meetingId,
      rsvpStatus: "accepted",
    });

    const headMeetings = await meetingsLib.listMeetingsForUser("head-zero");
    const found = headMeetings.find((m) => m.id === meetingId);
    expect(found).toBeDefined();
    expect(found?.myStatus).toBe("accepted");

    // Direct messages
    await messagesLib.sendDirectMessage({
      actorId: "member-1",
      peerId: "coord-1",
      content: "سلام، فایل پوستر آماده است.",
    });
    const convBefore = await messagesLib.listConversationsForUser("coord-1");
    expect(convBefore.totalUnread).toBeGreaterThanOrEqual(1);

    const thread = await messagesLib.getThreadWithPeer("coord-1", "member-1");
    expect(thread.messages.some((m) => m.content.includes("پوستر"))).toBe(true);

    const convAfter = await messagesLib.listConversationsForUser("coord-1");
    const peerConv = convAfter.conversations.find((c) => c.peer.id === "member-1");
    expect(peerConv?.unreadCount).toBe(0);
  });

  it("restricts term transitions to the secretary and keeps previous events in their own term",async()=>{
    const auth=await import("../src/lib/system-auth")
    const {POST}=await import("../src/app/api/terms/route")
    const mock=vi.spyOn(auth,"getCurrentSystemUser")
    const start=async(id:string,name:string)=>{
      const [user]=await db.select().from(schema.systemUsers).where(eq(schema.systemUsers.id,id))
      mock.mockResolvedValue(user)
      return POST(new Request("http://localhost/api/terms",{method:"POST",body:JSON.stringify({name})}))
    }
    try{
      for(const id of ["member-1","mentor-1","coord-1","head-zero"])expect((await start(id,"first")).status).toBe(403)
      const first=await start("sec","first")
      expect(first.status).toBe(201)
      const {id}=await first.json()
      const [bit]=await db.select().from(schema.circles).where(eq(schema.circles.slug,"zerobit"))
      const eventId=await structure.createCircle({actorId:"head-zero",parentId:bit.id,ownerId:"coord-1",kind:"event",title:"ایونت دوره اول"})
      expect((await start("sec","second")).status).toBe(201)
      expect((await start("sec","first")).status).toBe(409)
      const terms=await db.select().from(schema.systemTerms)
      expect(terms.filter(t=>t.isActive).map(t=>t.name)).toEqual(["second"])
      expect(terms.find(t=>t.id===id)?.endDate).toBeTruthy()
      const [event]=await db.select().from(schema.circles).where(eq(schema.circles.id,eventId))
      expect(event.termId).toBe(id)
    }finally{mock.mockRestore()}
  })
  it("limits association invites to active leaders and allows multi-use until time expiry or revoke", async () => {
    const { createInvite, listInvites, previewInvite, redeemInvite, revokeInvite } =
      await import("../src/lib/system-invites");
    const [bit] = await db.select().from(schema.circles).where(eq(schema.circles.slug, "zerobit"));
    await db.insert(schema.systemUsers).values(["invite-coordinator", "invite-mentor"].map(id => ({
      id, username: id, fullName: id, passwordHash: "fixture", createdAt: new Date().toISOString(),
    })));
    const eventId = await structure.createCircle({
      parentId: bit.id, kind: "event", title: "Invite test event", ownerId: "invite-coordinator", actorId: "head-zero",
    });
    await structure.addCircleMember({ actorId: "invite-coordinator", circleId: eventId, userId: "invite-mentor" });
    await structure.createCircleRole({ actorId: "invite-coordinator", circleId: eventId, title: "Mentor role", mentorId: "invite-mentor" });

    await expect(createInvite("member-1")).rejects.toMatchObject({ status: 403 });
    const secretary = await createInvite("sec");
    const head = await createInvite("head-zero");
    const coordinator = await createInvite("invite-coordinator");
    const mentor = await createInvite("invite-mentor");
    const token = (path: string) => path.split("/").at(-1)!;
    expect((await listInvites("invite-mentor")).map(invite => invite.id)).toEqual([mentor.id]);
    expect(await listInvites("sec")).toHaveLength(4);
    await expect(revokeInvite("invite-mentor", head.id)).rejects.toMatchObject({ status: 404 });

    await expect(redeemInvite(token(mentor.path), "sec")).resolves.toMatchObject({ alreadyMember: true });
    const account = { username: "new-invite-member", fullName: "Invite member", password: "test-only-passphrase" };
    const newcomer = await redeemInvite(token(mentor.path), null, account);
    const memberships = await db.select().from(schema.circleMemberships)
      .where(eq(schema.circleMemberships.userId, newcomer.id));
    expect(memberships.map(row => row.circleId)).toEqual([rootId]);

    // Same invite link remains valid for additional users until expiresAt or revoke
    await expect(previewInvite(token(mentor.path))).resolves.toMatchObject({ associationName: expect.any(String) });
    const account2 = { username: "new-invite-member-2", fullName: "Invite member 2", password: "test-only-passphrase" };
    const newcomer2 = await redeemInvite(token(mentor.path), null, account2);
    expect(newcomer2.alreadyMember).toBe(false);
    await expect(redeemInvite(token(head.path), null, account)).rejects.toMatchObject({ status: 409 });
    await expect(redeemInvite(token(head.path), "member-1")).resolves.toMatchObject({ alreadyMember: false });

    // A previously used invite can still be revoked manually before expiration
    await revokeInvite("invite-mentor", mentor.id);
    await expect(previewInvite(token(mentor.path))).rejects.toMatchObject({ status: 404 });

    await revokeInvite("sec", secretary.id);
    await expect(previewInvite(token(secretary.path))).rejects.toMatchObject({ status: 404 });
    const expired = await createInvite("sec");
    await db.update(schema.systemInvites).set({ expiresAt: "2000-01-01T00:00:00.000Z" })
      .where(eq(schema.systemInvites.id, expired.id));
    await expect(redeemInvite(token(expired.path), "member-2")).rejects.toMatchObject({ status: 404 });

    await structure.archiveEvent({ actorId: "invite-coordinator", circleId: eventId });
    await expect(previewInvite(token(coordinator.path))).rejects.toMatchObject({ status: 404 });
    await expect(createInvite("invite-mentor")).rejects.toMatchObject({ status: 403 });
  });

  it("moves tasks atomically and permanently deletes active or archived events with their dependents", async () => {
    const bit = (await db.select().from(schema.circles)).find((circle) => circle.slug === "zerobit")!;
    const eventId = await structure.createCircle({ actorId: "head-zero", parentId: bit.id, kind: "event", title: "رویداد حذف آزمایشی", ownerId: "coord-1" });
    await structure.addCircleMember({ actorId: "coord-1", circleId: eventId, userId: "mentor-1" });
    await structure.addCircleMember({ actorId: "coord-1", circleId: eventId, userId: "member-1" });
    const roleId = await structure.createCircleRole({ actorId: "coord-1", circleId: eventId, title: "تیم منتور", mentorId: "mentor-1" });
    const first = await tasksLib.createEventTask({ actorId: "coord-1", eventId, title: "کار اول", assigneeId: "member-1" });
    const second = await tasksLib.createEventTask({ actorId: "coord-1", eventId, title: "کار دوم" });
    await expect(tasksLib.moveTasksToRole({ actorId: "mentor-1", eventId, taskIds: [first], roleId })).rejects.toThrow();
    await expect(tasksLib.moveTasksToRole({ actorId: "coord-1", eventId, taskIds: [first, second], roleId })).rejects.toThrow();
    expect((await db.select().from(schema.eventTasks).where(eq(schema.eventTasks.id, second)))[0].roleId).toBeNull();
    await structure.addRoleMember({ actorId: "coord-1", roleId, userId: "member-1" });
    await tasksLib.moveTasksToRole({ actorId: "coord-1", eventId, taskIds: [first, second], roleId });
    await tasksLib.moveTasksToRole({ actorId: "coord-1", eventId, taskIds: [second], roleId, beforeId: first });
    expect((await tasksLib.listTasksForUser("coord-1", { eventId })).map(task => task.id)).toEqual([second, first]);
    expect((await db.select().from(schema.eventTasks).where(eq(schema.eventTasks.id, first)))[0].roleId).toBe(roleId);
    await structure.archiveEvent({ actorId: "coord-1", circleId: eventId });
    await structure.restoreEvent({ actorId: "coord-1", circleId: eventId });
    await expect(structure.deleteEventPermanently({ actorId: "member-1", circleId: eventId })).rejects.toThrow();
    await structure.deleteEventPermanently({ actorId: "coord-1", circleId: eventId });
    expect(await db.select().from(schema.circles).where(eq(schema.circles.id, eventId))).toHaveLength(0);
    expect(await db.select().from(schema.eventTasks).where(eq(schema.eventTasks.eventId, eventId))).toHaveLength(0);
    const archivedId = await structure.createCircle({ actorId: "head-zero", parentId: bit.id, kind: "event", title: "رویداد آرشیوی حذف آزمایشی", ownerId: "coord-1" });
    await structure.archiveEvent({ actorId: "coord-1", circleId: archivedId });
    await structure.deleteEventPermanently({ actorId: "coord-1", circleId: archivedId });
    expect(await db.select().from(schema.circles).where(eq(schema.circles.id, archivedId))).toHaveLength(0);
    expect((await client.execute("PRAGMA foreign_key_check")).rows).toHaveLength(0);
  });
});
