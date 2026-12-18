import { describe, expect, it } from "vitest";
import { assertCirclePlacement, assertOwnerReplacement, assertTaskStatus, isAncestorOwner, ownerTitle, resolveCirclePermissions, type CircleNode } from "../src/lib/system-rules";

const root: CircleNode = { id: "root", kind: "association", depth: 1, parentId: null, ownerId: "secretary", status: "active" };
const bit: CircleNode = { id: "bit", kind: "bit", depth: 2, parentId: "root", ownerId: "head", status: "active" };
const event: CircleNode = { id: "event", kind: "event", depth: 3, parentId: "bit", ownerId: "coordinator", status: "active" };

describe("system structure", () => {
  it("allows only documented circle paths", () => {
    expect(assertCirclePlacement(null, "association")).toBe(1);
    expect(assertCirclePlacement(root, "bit")).toBe(2);
    expect(assertCirclePlacement(root, "event")).toBe(2);
    expect(assertCirclePlacement(bit, "event")).toBe(3);
    expect(() => assertCirclePlacement(event, "workgroup")).toThrow();
    expect(() => assertCirclePlacement(bit, "workgroup")).toThrow();
  });
  it("grants owner access through ancestors but not siblings", () => {
    expect(isAncestorOwner("secretary", event, [root, bit])).toBe(true);
    expect(isAncestorOwner("head", event, [root, bit])).toBe(true);
    expect(isAncestorOwner("other-head", event, [root, bit])).toBe(false);
  });
  it("requires a successor and consistent task responsibility", () => {
    expect(() => assertOwnerReplacement("head", null)).toThrow();
    expect(() => assertTaskStatus("in_progress", null)).toThrow();
    expect(() => assertTaskStatus("unassigned", "member")).toThrow();
    expect(() => assertTaskStatus("unassigned", null)).not.toThrow();
  });
  it("derives owner title and scopes manager rights to ancestors", () => {
    expect(ownerTitle(bit)).toBe("head_of_bit");
    expect(ownerTitle(event)).toBe("coordinator");
    const head = resolveCirclePermissions({ actorId: "head", circle: event, ancestors: [root, bit], activeMembershipCircleIds: [], mentoredRoleIds: [] });
    const peer = resolveCirclePermissions({ actorId: "other-head", circle: event, ancestors: [root, bit], activeMembershipCircleIds: ["event"], mentoredRoleIds: ["role-1"] });
    expect(head.canManageCircle).toBe(true);
    expect(peer.canView).toBe(true);
    expect(peer.canManageCircle).toBe(false);
    expect(peer.canManageRole("role-1")).toBe(true);
    const formerMember = resolveCirclePermissions({ actorId: "former", circle: event, ancestors: [root, bit], activeMembershipCircleIds: [], mentoredRoleIds: ["role-1"] });
    expect(formerMember.canManageRole("role-1")).toBe(false);
  });
});
