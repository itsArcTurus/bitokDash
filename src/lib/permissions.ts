import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { associationMemberships, bitMemberships, bits, terms } from "@/db/schema";
import type { AssociationRole, BitRole } from "./constants";

export interface EffectivePermissions {
  associationRole: AssociationRole;
  isSecretary: boolean;
  coordinatedBitIds: string[];
  memberBitIds: string[];
  mentorBitIds: string[];
  canManageBits: boolean;
  canManageTerms: boolean;
  canManageInvites: boolean;
  canViewAnyWorkload: boolean;
  canCreateAnyMeeting: boolean;
  canManageMeetings: (bitId: string | null) => boolean;
  canViewWorkloadForBit: (bitId: string) => boolean;
  canManageBitMembers: (bitId: string) => boolean;
  canManageTags: (bitId: string | null) => boolean;
  canCreateTaskInBit: (bitId: string) => boolean;
  canEditTask: (
    task: { bitId: string; assigneeId: string | null },
    userId: string
  ) => boolean;
  canCompleteOrRequestPauseTask: (
    task: { bitId: string; assigneeId: string | null },
    userId: string
  ) => boolean;
  canClaimUnassignedTask: (task: {
    bitId: string;
    assigneeId: string | null;
  }) => boolean;
  canResolvePauseRequest: (bitId: string) => boolean;
  canCancelTask: (bitId: string) => boolean;
  canRestoreTask: (bitId: string) => boolean;
  canCommentOnTask: (bitId: string) => boolean;
}

export function resolveEffectivePermissions(input: {
  associationRole: AssociationRole;
  bitMemberships: Array<{ bitId: string; role: BitRole }>;
}): EffectivePermissions {
  const isSecretary = input.associationRole === "secretary";
  const coordinatedBitIds: string[] = [];
  const memberBitIds: string[] = [];
  const mentorBitIds: string[] = [];

  for (const bm of input.bitMemberships) {
    if (bm.role === "coordinator") {
      if (!coordinatedBitIds.includes(bm.bitId)) coordinatedBitIds.push(bm.bitId);
    } else if (bm.role === "member") {
      if (!memberBitIds.includes(bm.bitId)) memberBitIds.push(bm.bitId);
    } else if (bm.role === "mentor") {
      if (!mentorBitIds.includes(bm.bitId)) mentorBitIds.push(bm.bitId);
    }
  }

  const coordSet = new Set(coordinatedBitIds);
  const memberSet = new Set(memberBitIds);
  const mentorSet = new Set(mentorBitIds);

  return {
    associationRole: input.associationRole,
    isSecretary,
    coordinatedBitIds,
    memberBitIds,
    mentorBitIds,
    canManageBits: isSecretary,
    canManageTerms: isSecretary,
    canManageInvites: isSecretary,
    canViewAnyWorkload: isSecretary || coordinatedBitIds.length > 0,
    canCreateAnyMeeting: isSecretary || coordinatedBitIds.length > 0,
    canManageMeetings: (bitId) =>
      isSecretary || (bitId !== null && coordSet.has(bitId)),
    canViewWorkloadForBit: (bitId) => isSecretary || coordSet.has(bitId),
    canManageBitMembers: (bitId) => isSecretary || coordSet.has(bitId),
    canManageTags: (bitId) =>
      isSecretary || (bitId !== null && coordSet.has(bitId)),
    canCreateTaskInBit: (bitId) => isSecretary || coordSet.has(bitId),
    canEditTask: (task) => isSecretary || coordSet.has(task.bitId),
    canCompleteOrRequestPauseTask: (task, userId) =>
      isSecretary ||
      coordSet.has(task.bitId) ||
      (memberSet.has(task.bitId) && task.assigneeId === userId),
    canClaimUnassignedTask: (task) =>
      task.assigneeId === null &&
      (isSecretary || coordSet.has(task.bitId) || memberSet.has(task.bitId)),
    canResolvePauseRequest: (bitId) => isSecretary || coordSet.has(bitId),
    canCancelTask: (bitId) => isSecretary || coordSet.has(bitId),
    canRestoreTask: (bitId) => isSecretary || coordSet.has(bitId),
    canCommentOnTask: (bitId) =>
      isSecretary ||
      coordSet.has(bitId) ||
      memberSet.has(bitId) ||
      mentorSet.has(bitId),
  };
}

export async function getUserPermissions(
  userId: string,
  associationId: string
): Promise<EffectivePermissions | null> {
  const [assocMembership] = await db
    .select()
    .from(associationMemberships)
    .where(
      and(
        eq(associationMemberships.userId, userId),
        eq(associationMemberships.associationId, associationId)
      )
    );

  if (!assocMembership) return null;

  const userBits = await db
    .select({
      bitId: bitMemberships.bitId,
      role: bitMemberships.role,
    })
    .from(bitMemberships)
    .innerJoin(bits, eq(bits.id, bitMemberships.bitId))
    .where(
      and(
        eq(bitMemberships.userId, userId),
        eq(bits.associationId, associationId)
      )
    );

  return resolveEffectivePermissions({
    associationRole: assocMembership.role,
    bitMemberships: userBits,
  });
}

export async function assertTermWritable(termId: string) {
  const [term] = await db.select().from(terms).where(eq(terms.id, termId));
  if (!term) {
    throw new Error("دوره انتخاب‌شده یافت نشد");
  }
  if (!term.isActive) {
    throw new Error("این دوره بسته شده و فقط خواندنی است");
  }
  return term;
}
