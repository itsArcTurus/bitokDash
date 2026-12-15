import { describe, it, expect } from "vitest";
import { resolveEffectivePermissions } from "@/lib/permissions";

describe("Cumulative RBAC permissions", () => {
  it("grants only read-only association access to plain association member", () => {
    const perms = resolveEffectivePermissions({
      associationRole: "member",
      bitMemberships: [],
    });

    expect(perms.isSecretary).toBe(false);
    expect(perms.canManageBits).toBe(false);
    expect(perms.canViewAnyWorkload).toBe(false);
    expect(perms.canViewWorkloadForBit("bit-1")).toBe(false);
    expect(perms.canCreateTaskInBit("bit-1")).toBe(false);
    expect(perms.canEditTask({ bitId: "bit-1", assigneeId: "u1" }, "u1")).toBe(
      false
    );
  });

  it("accumulates permissions across multiple bits without stripping lower roles", () => {
    const perms = resolveEffectivePermissions({
      associationRole: "member",
      bitMemberships: [
        { bitId: "bit-challenge", role: "coordinator" },
        { bitId: "bit-media", role: "member" },
        { bitId: "bit-zerobit", role: "mentor" },
      ],
    });

    expect(perms.coordinatedBitIds).toEqual(["bit-challenge"]);
    expect(perms.memberBitIds).toEqual(["bit-media"]);
    expect(perms.mentorBitIds).toEqual(["bit-zerobit"]);

    // Coordinator capabilities on bit-challenge
    expect(perms.canCreateTaskInBit("bit-challenge")).toBe(true);
    expect(perms.canResolvePauseRequest("bit-challenge")).toBe(true);
    expect(perms.canRestoreTask("bit-challenge")).toBe(true);
    expect(perms.canViewWorkloadForBit("bit-challenge")).toBe(true);

    // Member capabilities on bit-media (NOT coordinator)
    expect(perms.canCreateTaskInBit("bit-media")).toBe(false);
    expect(perms.canViewWorkloadForBit("bit-media")).toBe(false);
    expect(
      perms.canCompleteOrRequestPauseTask(
        { bitId: "bit-media", assigneeId: "u-sara" },
        "u-sara"
      )
    ).toBe(true);
    expect(
      perms.canClaimUnassignedTask({ bitId: "bit-media", assigneeId: null })
    ).toBe(true);

    // Mentor capabilities on bit-zerobit
    expect(perms.canCommentOnTask("bit-zerobit")).toBe(true);
    expect(perms.canCompleteOrRequestPauseTask({ bitId: "bit-zerobit", assigneeId: "u-sara" }, "u-sara")).toBe(false);
  });

  it("denies workload access to mentors and bit members", () => {
    const mentor = resolveEffectivePermissions({
      associationRole: "member",
      bitMemberships: [{ bitId: "bit-1", role: "mentor" }],
    });
    const member = resolveEffectivePermissions({
      associationRole: "member",
      bitMemberships: [{ bitId: "bit-1", role: "member" }],
    });
    expect(mentor.canViewAnyWorkload).toBe(false);
    expect(member.canViewAnyWorkload).toBe(false);
  });

  it("grants full association management and cross-bit workload access to Secretary", () => {
    const secretary = resolveEffectivePermissions({
      associationRole: "secretary",
      bitMemberships: [],
    });

    expect(secretary.isSecretary).toBe(true);
    expect(secretary.canManageBits).toBe(true);
    expect(secretary.canManageTerms).toBe(true);
    expect(secretary.canManageInvites).toBe(true);
    expect(secretary.canViewAnyWorkload).toBe(true);
    expect(secretary.canViewWorkloadForBit("any-bit")).toBe(true);
    expect(secretary.canCreateTaskInBit("any-bit")).toBe(true);
    expect(secretary.canCancelTask("any-bit")).toBe(true);
    expect(secretary.canRestoreTask("any-bit")).toBe(true);
  });

  it("enforces meeting creation and management permissions by role and bit", () => {
    const secretary = resolveEffectivePermissions({
      associationRole: "secretary",
      bitMemberships: [],
    });
    expect(secretary.canCreateAnyMeeting).toBe(true);
    expect(secretary.canManageMeetings(null)).toBe(true);
    expect(secretary.canManageMeetings("bit-a")).toBe(true);

    const coordinator = resolveEffectivePermissions({
      associationRole: "member",
      bitMemberships: [{ bitId: "bit-a", role: "coordinator" }],
    });
    expect(coordinator.canCreateAnyMeeting).toBe(true);
    expect(coordinator.canManageMeetings(null)).toBe(false);
    expect(coordinator.canManageMeetings("bit-a")).toBe(true);
    expect(coordinator.canManageMeetings("bit-b")).toBe(false);

    const bitMember = resolveEffectivePermissions({
      associationRole: "member",
      bitMemberships: [{ bitId: "bit-a", role: "member" }],
    });
    expect(bitMember.canCreateAnyMeeting).toBe(false);
    expect(bitMember.canManageMeetings("bit-a")).toBe(false);

    const mentor = resolveEffectivePermissions({
      associationRole: "member",
      bitMemberships: [{ bitId: "bit-a", role: "mentor" }],
    });
    expect(mentor.canCreateAnyMeeting).toBe(false);
    expect(mentor.canManageMeetings("bit-a")).toBe(false);

    const plainMember = resolveEffectivePermissions({
      associationRole: "member",
      bitMemberships: [],
    });
    expect(plainMember.canCreateAnyMeeting).toBe(false);
    expect(plainMember.canManageMeetings(null)).toBe(false);
    expect(plainMember.canManageMeetings("bit-a")).toBe(false);
  });
});
