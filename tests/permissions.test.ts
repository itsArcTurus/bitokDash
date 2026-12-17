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
    ).toBe(false);

    // Mentor capabilities on bit-zerobit (cannot edit unrelated tasks not assigned to them)
    expect(perms.canCommentOnTask("bit-zerobit")).toBe(true);
    expect(perms.canCompleteOrRequestPauseTask({ bitId: "bit-zerobit", assigneeId: "u-other" }, "u-sara")).toBe(false);
    // Any assignee can complete/pause their own assigned task
    expect(perms.canCompleteOrRequestPauseTask({ bitId: "bit-zerobit", assigneeId: "u-sara" }, "u-sara")).toBe(true);
  });

  it("enforces hierarchical and cumulative task visibility across all 6 roles", () => {
    const coreUsers = ["u-sec", "u-core", "u-coord"];

    const taskBySec = { bitId: "bit-a", assigneeId: "u-sec", tags: [] };
    const taskByCore = { bitId: "bit-b", assigneeId: "u-core", tags: [] };
    const taskByCoord = { bitId: "bit-a", assigneeId: "u-coord", tags: [] };
    const taskByBitMemberA = { bitId: "bit-a", assigneeId: "u-mem-a", tags: [{ id: "tag-team1" }] };
    const taskByBitMemberB = { bitId: "bit-b", assigneeId: "u-mem-b", tags: [{ id: "tag-team2" }] };
    const taskUnassignedA = { bitId: "bit-a", assigneeId: null, tags: [] };

    // 1. Secretary sees everything
    const sec = resolveEffectivePermissions({
      associationRole: "secretary",
      bitMemberships: [],
      coreCircleUserIds: coreUsers,
    });
    expect(sec.isCoreCircle).toBe(true);
    expect(sec.canViewTask(taskByBitMemberB, "u-sec")).toBe(true);
    expect(sec.canViewTask(taskUnassignedA, "u-sec")).toBe(true);

    // 2. Core Circle Member sees all core circle tasks, NOT bit-member tasks
    const core = resolveEffectivePermissions({
      associationRole: "core_member",
      bitMemberships: [],
      coreCircleUserIds: coreUsers,
    });
    expect(core.isCoreCircle).toBe(true);
    expect(core.canViewAssociationOverview).toBe(true);
    expect(core.canViewMeetings).toBe(true);
    expect(core.canViewTask(taskBySec, "u-core")).toBe(true);
    expect(core.canViewTask(taskByCore, "u-core")).toBe(true);
    expect(core.canViewTask(taskByCoord, "u-core")).toBe(true);
    expect(core.canViewTask(taskByBitMemberA, "u-core")).toBe(false);
    expect(core.canViewTask(taskByBitMemberB, "u-core")).toBe(false);

    // 3. Coordinator sees core circle tasks + all tasks in their own bit
    const coord = resolveEffectivePermissions({
      associationRole: "member",
      bitMemberships: [{ bitId: "bit-a", role: "coordinator" }],
      coreCircleUserIds: coreUsers,
    });
    expect(coord.isCoreCircle).toBe(true);
    expect(coord.canViewTask(taskBySec, "u-coord")).toBe(true);
    expect(coord.canViewTask(taskByCore, "u-coord")).toBe(true);
    expect(coord.canViewTask(taskByBitMemberA, "u-coord")).toBe(true);
    expect(coord.canViewTask(taskUnassignedA, "u-coord")).toBe(true);
    expect(coord.canViewTask(taskByBitMemberB, "u-coord")).toBe(false);

    // 4. Standalone Mentor sees only their tag/team tasks + own assigned tasks
    const mentor = resolveEffectivePermissions({
      associationRole: "member",
      bitMemberships: [{ bitId: "bit-a", role: "mentor" }],
      mentorTagIds: ["tag-team1"],
      coreCircleUserIds: coreUsers,
    });
    expect(mentor.isCoreCircle).toBe(false);
    expect(mentor.canViewAssociationOverview).toBe(false);
    expect(mentor.canViewMeetings).toBe(false);
    expect(mentor.canViewTask(taskByBitMemberA, "u-mentor")).toBe(true);
    expect(mentor.canViewTask(taskByBitMemberB, "u-mentor")).toBe(false);
    expect(mentor.canViewTask({ bitId: "bit-b", assigneeId: "u-mentor", tags: [] }, "u-mentor")).toBe(true);
    // Mentor monitors & guides team tasks, does NOT manage team structure or edit/complete others' tasks
    expect(mentor.canCreateTaskInTag("bit-a", ["tag-team1"])).toBe(false);
    expect(mentor.canManageTagTeam("tag-team1", "bit-a")).toBe(false);
    expect(mentor.canEditTask(taskByBitMemberA, "u-mentor")).toBe(false);
    expect(mentor.canCompleteOrRequestPauseTask(taskByBitMemberA, "u-mentor")).toBe(false);
    expect(mentor.canCompleteOrRequestPauseTask({ bitId: "bit-a", assigneeId: "u-mentor", tags: [{ id: "tag-team1" }] }, "u-mentor")).toBe(true);

    // 5. Core Circle + Mentor (cumulative!) sees core circle tasks + their tag/team tasks
    const coreMentor = resolveEffectivePermissions({
      associationRole: "core_member",
      bitMemberships: [{ bitId: "bit-a", role: "mentor" }],
      mentorTagIds: ["tag-team1"],
      coreCircleUserIds: coreUsers,
    });
    expect(coreMentor.canViewTask(taskBySec, "u-core-mentor")).toBe(true);
    expect(coreMentor.canViewTask(taskByBitMemberA, "u-core-mentor")).toBe(true);
    expect(coreMentor.canViewTask(taskByBitMemberB, "u-core-mentor")).toBe(false);

    // 6. Bit Member & Regular Member see ONLY tasks assigned to themselves
    const bitMember = resolveEffectivePermissions({
      associationRole: "member",
      bitMemberships: [{ bitId: "bit-a", role: "member" }],
      coreCircleUserIds: coreUsers,
    });
    expect(bitMember.canViewTask(taskByBitMemberA, "u-mem-a")).toBe(true);
    expect(bitMember.canViewTask(taskBySec, "u-mem-a")).toBe(false);
    expect(bitMember.canViewTask(taskUnassignedA, "u-mem-a")).toBe(false);

    const regularMember = resolveEffectivePermissions({
      associationRole: "member",
      bitMemberships: [],
      coreCircleUserIds: coreUsers,
    });
    expect(regularMember.canViewTask({ bitId: "bit-b", assigneeId: "u-reg", tags: [] }, "u-reg")).toBe(true);
    expect(regularMember.canViewTask(taskByBitMemberA, "u-reg")).toBe(false);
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
