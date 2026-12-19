import { and, eq, isNull, inArray } from "drizzle-orm";
import { systemDb } from "./system-db";
import { circleMemberships, circleRoles, circles, systemAudit, systemUsers, taskRequests } from "./system-schema";
import { hashPassword } from "../lib/system-auth";
import { DEMO_ACCOUNTS } from "../lib/demo-accounts";

const moves = [
  ["c-bitchallenge", "u-sara", "u-reyhane"],
  ["c-bitroad", "u-ali", "u-amir"],
  ["c-zerobit", "u-mahdi", "u-amir"],
  ["c-ev-ai", "u-ali", "u-sara"],
] as const;

// Only update known fixtures. No reset, deletion, or changes to task history.
export async function alignDemo() {
  const marker = "demo.roles.v2";
  const member = DEMO_ACCOUNTS.find(a => a.username === "demo_member")!;
  const passwordHash = await hashPassword(crypto.randomUUID());
  const now = new Date().toISOString();
  await systemDb.transaction(async tx => {
    const [done] = await tx.select({id: systemAudit.id}).from(systemAudit).where(eq(systemAudit.id, marker));
    if (done) return;
    const users = await tx.select({id: systemUsers.id, username: systemUsers.username})
      .from(systemUsers).where(eq(systemUsers.isActive, true));
    for (const username of ["mahdi", "sara", "ali", "hamedi", "niloofar", "amir", "reyhane"]) {
      if (!users.some(u => u.id === "u-" + username && u.username === username)) throw Error("Unexpected demo accounts");
    }
    const [root] = await tx.select().from(circles).where(eq(circles.id, "c-assoc"));
    if (root?.kind !== "association" || root.ownerId !== "u-mahdi") throw Error("Unexpected association");
    await tx.insert(systemUsers).values({
      id: "u-demo_member", username: member.username, fullName: member.name, passwordHash, createdAt: now,
    });
    async function join(circleId: string, userId: string) {
      const [existing] = await tx.select().from(circleMemberships).where(and(
        eq(circleMemberships.circleId, circleId), eq(circleMemberships.userId, userId), isNull(circleMemberships.leftAt)));
      if (!existing) await tx.insert(circleMemberships).values({id: crypto.randomUUID(), circleId, userId, joinedAt: now});
    }
    await join(root.id, "u-demo_member");
    for (const [id, before, after] of moves) {
      await join(id, after);
      const changed = await tx.update(circles).set({ownerId: after})
        .where(and(eq(circles.id, id), eq(circles.ownerId, before))).returning({id: circles.id});
      if (!changed.length) throw Error("Unexpected demo owner for " + id);
    }
    await tx.update(circleRoles).set({mentorId: null}).where(and(
      eq(circleRoles.id, "r-infra"), eq(circleRoles.mentorId, "u-mahdi")));
    const [role] = await tx.select().from(circleRoles).where(eq(circleRoles.id, "r-questions"));
    if (role?.mentorId !== "u-hamedi" || role.circleId !== "c-ev-algo") throw Error("Unexpected demo reviewer");
    await tx.update(taskRequests).set({reviewerId: "u-hamedi"}).where(and(
      inArray(taskRequests.id, ["req-1","req-2"]), inArray(taskRequests.taskId, ["t-1","t-3"]),
      eq(taskRequests.status,"pending"), eq(taskRequests.reviewerId, "u-sara")));
    await tx.insert(systemAudit).values({
      id: marker, circleId: root.id, actorId: root.ownerId, entityType: "demo", entityId: root.id,
      action: "demo.roles.aligned", afterJson: JSON.stringify({moves}), createdAt: now,
    });
  });
}
