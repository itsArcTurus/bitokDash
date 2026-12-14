import type { TaskStatus } from "./constants";
import { formatRelativeJalali } from "./jalali";
import type { EffectivePermissions } from "./permissions";
import { isMemberOverloaded } from "./task-rules";

export interface WorkloadMemberInput {
  id: string;
  fullName: string;
  avatarColor: string;
}

export interface WorkloadBitMembershipInput {
  userId: string;
  bitId: string;
  role: "coordinator" | "member" | "mentor";
}

export interface WorkloadTaskInput {
  id: string;
  bitId: string;
  assigneeId: string | null;
  status: TaskStatus;
  deadline: string | null;
  deletedAt: string | null;
}

export interface MemberWorkloadRow {
  userId: string;
  fullName: string;
  avatarColor: string;
  completedCount: number;
  inProgressCount: number;
  overdueCount: number;
  blockedOrPausedCount: number;
  otherBitsActiveCount: number;
  otherBitsOverdueCount: number;
  totalActiveCount: number;
  totalOverdueCount: number;
  isOverloaded: boolean;
}

export type WorkloadResult =
  | { forbidden: true }
  | {
      forbidden: false;
      scope: "association" | "bits";
      rows: MemberWorkloadRow[];
    };

export function computeAuthorizedWorkload(input: {
  permissions: EffectivePermissions;
  members: WorkloadMemberInput[];
  bitMemberships: WorkloadBitMembershipInput[];
  tasks: WorkloadTaskInput[];
  bitFilterId?: string | null;
  now?: Date;
}): WorkloadResult {
  const { permissions, members, bitMemberships, tasks, bitFilterId } = input;
  const now = input.now ?? new Date();

  if (!permissions.canViewAnyWorkload) {
    return { forbidden: true };
  }

  if (bitFilterId && !permissions.canViewWorkloadForBit(bitFilterId)) {
    return { forbidden: true };
  }

  const managedBitSet = new Set(permissions.coordinatedBitIds);

  // Determine which users are visible to this manager
  let visibleMembers = members;
  if (!permissions.isSecretary) {
    const allowedUserIds = new Set(
      bitMemberships
        .filter((bm) =>
          bitFilterId
            ? bm.bitId === bitFilterId
            : managedBitSet.has(bm.bitId)
        )
        .map((bm) => bm.userId)
    );
    visibleMembers = members.filter((m) => allowedUserIds.has(m.id));
  } else if (bitFilterId) {
    const allowedUserIds = new Set(
      bitMemberships
        .filter((bm) => bm.bitId === bitFilterId)
        .map((bm) => bm.userId)
    );
    visibleMembers = members.filter((m) => allowedUserIds.has(m.id));
  }

  const activeTasks = tasks.filter((t) => !t.deletedAt && t.assigneeId);

  const rows: MemberWorkloadRow[] = visibleMembers.map((member) => {
    const memberTasks = activeTasks.filter((t) => t.assigneeId === member.id);

    let completedCount = 0;
    let inProgressCount = 0;
    let overdueCount = 0;
    let blockedOrPausedCount = 0;
    let otherBitsActiveCount = 0;
    let otherBitsOverdueCount = 0;

    for (const t of memberTasks) {
      const inScopedView = permissions.isSecretary
        ? !bitFilterId || t.bitId === bitFilterId
        : bitFilterId
          ? t.bitId === bitFilterId
          : managedBitSet.has(t.bitId);

      const rel = formatRelativeJalali(t.deadline, now);
      const isActive =
        t.status === "in_progress" ||
        t.status === "pause_requested" ||
        t.status === "blocked";
      const isOverdueActive = isActive && rel.isOverdue;

      if (inScopedView) {
        if (t.status === "completed") completedCount++;
        else if (t.status === "in_progress") inProgressCount++;
        else if (t.status === "blocked" || t.status === "pause_requested") {
          blockedOrPausedCount++;
        }
        if (isOverdueActive) overdueCount++;
      } else if (isActive) {
        // Cross-bit anonymization: aggregate count only, zero task details
        otherBitsActiveCount++;
        if (isOverdueActive) otherBitsOverdueCount++;
      }
    }

    const totalActiveCount =
      inProgressCount + blockedOrPausedCount + otherBitsActiveCount;
    const totalOverdueCount = overdueCount + otherBitsOverdueCount;

    return {
      userId: member.id,
      fullName: member.fullName,
      avatarColor: member.avatarColor,
      completedCount,
      inProgressCount,
      overdueCount,
      blockedOrPausedCount,
      otherBitsActiveCount,
      otherBitsOverdueCount,
      totalActiveCount,
      totalOverdueCount,
      isOverloaded: isMemberOverloaded(totalActiveCount, totalOverdueCount),
    };
  });

  rows.sort((a, b) => {
    if (a.isOverloaded !== b.isOverloaded) return a.isOverloaded ? -1 : 1;
    return b.totalActiveCount - a.totalActiveCount;
  });

  return {
    forbidden: false,
    scope: permissions.isSecretary ? "association" : "bits",
    rows,
  };
}
