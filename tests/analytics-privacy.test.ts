import { describe, it, expect } from "vitest";
import { computeAuthorizedWorkload } from "@/lib/workload-analytics";
import { resolveEffectivePermissions } from "@/lib/permissions";

describe("Workload analytics privacy & cross-bit anonymization", () => {
  const members = [
    { id: "u-ali", fullName: "علی رضایی", avatarColor: "#D97706" },
    { id: "u-parsa", fullName: "پارسا حسینی", avatarColor: "#059669" },
    { id: "u-zahra", fullName: "زهرا شریفی", avatarColor: "#DB2777" },
  ];

  const bitMemberships = [
    { userId: "u-ali", bitId: "bit-challenge", role: "member" as const },
    { userId: "u-ali", bitId: "bit-road", role: "member" as const },
    { userId: "u-parsa", bitId: "bit-zerobit", role: "coordinator" as const },
    { userId: "u-zahra", bitId: "bit-media", role: "coordinator" as const },
  ];

  const now = new Date("2026-12-15T12:00:00.000Z");
  const tasks = [
    // Ali: 3 in BitChallenge (1 overdue), 3 in BitRoad (1 overdue) -> total 6 active (Overloaded!)
    {
      id: "1",
      bitId: "bit-challenge",
      assigneeId: "u-ali",
      status: "in_progress" as const,
      deadline: "2026-12-10T12:00:00.000Z", // overdue
      deletedAt: null,
    },
    {
      id: "2",
      bitId: "bit-challenge",
      assigneeId: "u-ali",
      status: "in_progress" as const,
      deadline: "2026-12-20T12:00:00.000Z",
      deletedAt: null,
    },
    {
      id: "3",
      bitId: "bit-challenge",
      assigneeId: "u-ali",
      status: "in_progress" as const,
      deadline: "2026-12-22T12:00:00.000Z",
      deletedAt: null,
    },
    {
      id: "4",
      bitId: "bit-road",
      assigneeId: "u-ali",
      status: "in_progress" as const,
      deadline: "2026-12-11T12:00:00.000Z", // overdue
      deletedAt: null,
    },
    {
      id: "5",
      bitId: "bit-road",
      assigneeId: "u-ali",
      status: "in_progress" as const,
      deadline: "2026-12-25T12:00:00.000Z",
      deletedAt: null,
    },
    {
      id: "6",
      bitId: "bit-road",
      assigneeId: "u-ali",
      status: "in_progress" as const,
      deadline: "2026-12-26T12:00:00.000Z",
      deletedAt: null,
    },
    // Zahra: only in BitMedia
    {
      id: "7",
      bitId: "bit-media",
      assigneeId: "u-zahra",
      status: "completed" as const,
      deadline: "2026-12-10T12:00:00.000Z",
      deletedAt: null,
    },
  ];

  it("forbids non-manager roles from accessing workload analytics", () => {
    const memberPerms = resolveEffectivePermissions({
      associationRole: "member",
      bitMemberships: [{ bitId: "bit-challenge", role: "member" }],
    });
    const result = computeAuthorizedWorkload({
      permissions: memberPerms,
      members,
      bitMemberships,
      tasks,
      now,
    });
    expect(result.forbidden).toBe(true);
  });

  it("scopes Bit Coordinator strictly to their own bit members with anonymous other-bit counts", () => {
    const coordPerms = resolveEffectivePermissions({
      associationRole: "member",
      bitMemberships: [{ bitId: "bit-challenge", role: "coordinator" }],
    });

    const result = computeAuthorizedWorkload({
      permissions: coordPerms,
      members,
      bitMemberships,
      tasks,
      now,
    });

    expect(result.forbidden).toBe(false);
    if (result.forbidden) return;

    // Only Ali belongs to bit-challenge; Zahra & Parsa must NOT appear
    expect(result.rows.map((r) => r.userId)).toEqual(["u-ali"]);

    const ali = result.rows[0];
    expect(ali.inProgressCount).toBe(3); // BitChallenge active
    expect(ali.overdueCount).toBe(1); // BitChallenge overdue
    expect(ali.otherBitsActiveCount).toBe(3); // Anonymized count from BitRoad
    expect(ali.otherBitsOverdueCount).toBe(1);
    expect(ali.isOverloaded).toBe(true); // 6 active total >= 5
  });

  it("gives Secretary full visibility across all members and bits", () => {
    const secPerms = resolveEffectivePermissions({
      associationRole: "secretary",
      bitMemberships: [],
    });

    const result = computeAuthorizedWorkload({
      permissions: secPerms,
      members,
      bitMemberships,
      tasks,
      now,
    });

    expect(result.forbidden).toBe(false);
    if (result.forbidden) return;
    expect(result.rows).toHaveLength(3);
    const ali = result.rows.find((r) => r.userId === "u-ali")!;
    expect(ali.inProgressCount).toBe(6);
    expect(ali.overdueCount).toBe(2);
    expect(ali.otherBitsActiveCount).toBe(0);
    expect(ali.isOverloaded).toBe(true);
  });
});
