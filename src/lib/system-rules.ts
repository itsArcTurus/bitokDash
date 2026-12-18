export type CircleKind = "association" | "bit" | "event" | "workgroup";
export type CircleNode = { id: string; kind: CircleKind; depth: number; parentId: string | null; ownerId: string; status: "active" | "completed" | "archived" };

export function assertCirclePlacement(parent: CircleNode | null, kind: CircleKind): number {
  if (!parent) {
    if (kind !== "association") throw new Error("فقط انجمن می‌تواند دایرهٔ ریشه باشد.");
    return 1;
  }
  if (parent.status !== "active") throw new Error("دایرهٔ غیرفعال نمی‌تواند زیرمجموعهٔ جدید داشته باشد.");
  const allowed: Record<CircleKind, CircleKind[]> = {
    association: ["bit", "event"],
    bit: ["event"],
    event: parent.depth === 2 ? ["workgroup"] : [],
    workgroup: [],
  };
  if (!allowed[parent.kind].includes(kind) || parent.depth >= 3) {
    throw new Error("این نوع زیرمجموعه یا عمق Circle مجاز نیست.");
  }
  return parent.depth + 1;
}

export function isAncestorOwner(actorId: string, circle: CircleNode, ancestors: CircleNode[]): boolean {
  if (circle.ownerId === actorId) return true;
  let parentId = circle.parentId;
  const seen = new Set<string>();
  while (parentId) {
    if (seen.has(parentId)) throw new Error("چرخه در ساختار Circle وجود دارد.");
    seen.add(parentId);
    const parent = ancestors.find((item) => item.id === parentId);
    if (!parent) throw new Error("زنجیرهٔ بالادستی Circle ناقص است.");
    if (parent.ownerId === actorId) return true;
    parentId = parent.parentId;
  }
  return false;
}

export function assertOwnerReplacement(currentOwnerId: string, nextOwnerId: string | null) {
  if (!nextOwnerId || nextOwnerId === currentOwnerId) {
    throw new Error("پیش از خروج Owner باید جانشین متفاوت و معتبر تعیین شود.");
  }
}

export function assertTaskStatus(status: string, assigneeId: string | null) {
  if ((status === "unassigned") !== (assigneeId === null)) {
    throw new Error("تسک بدون مسئول باید وضعیت Unassigned داشته باشد.");
  }
}

export type OwnerTitle = "secretary" | "head_of_bit" | "coordinator" | "mentor";

export function ownerTitle(circle: Pick<CircleNode, "kind">): OwnerTitle {
  switch (circle.kind) {
    case "association": return "secretary";
    case "bit": return "head_of_bit";
    case "event": return "coordinator";
    case "workgroup": return "mentor";
  }
}

export function resolveCirclePermissions(input: {
  actorId: string;
  circle: CircleNode;
  ancestors: CircleNode[];
  activeMembershipCircleIds: string[];
  mentoredRoleIds: string[];
}) {
  const isOwner = isAncestorOwner(input.actorId, input.circle, input.ancestors);
  const isMember = input.activeMembershipCircleIds.includes(input.circle.id);
  return {
    canView: isOwner || isMember,
    canManageCircle: isOwner,
    canManageMembers: isOwner,
    canCreateChild: isOwner && input.circle.status === "active" && input.circle.depth < 3,
    canManageRole: (roleId: string) => isOwner || (isMember && input.mentoredRoleIds.includes(roleId)),
    canSendCircleNotification: isOwner,
  };
}
