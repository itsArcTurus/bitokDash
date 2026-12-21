import { and, eq, inArray, isNull } from "drizzle-orm";
import { systemDb } from "@/db/system-db";
import {
  circleMemberships,
  circleRoles,
  eventTasks,
  roleMembers,
  systemUsers,
  taskRequests,
} from "@/db/system-schema";
import { getVisibleCirclesForUser } from "./system-permissions";

export interface RoleOverviewMember {
  userId: string;
  fullName: string;
  activeCount: number;
  completedCount: number;
  overdueCount: number;
  pausedCount: number;
}

export interface RoleOverviewItem {
  id: string;
  circleId: string;
  circleTitle: string;
  circleKind: "association" | "bit" | "event" | "workgroup";
  circleStatus: "active" | "completed" | "archived";
  parentBitTitle: string | null;
  title: string;
  description: string;
  mentorId: string | null;
  mentorName: string | null;
  members: RoleOverviewMember[];
  stats: {
    total: number;
    inProgress: number;
    completed: number;
    unassigned: number;
    paused: number;
    overdue: number;
    pendingRequests: number;
  };
  canManageCircle: boolean;
  canManageRole: boolean;
  isMyMentoredRole: boolean;
  isMyMemberRole: boolean;
}

export interface ScopedTeamWorkloadRow {
  userId: string;
  fullName: string;
  roleTitles: string[];
  activeCount: number;
  overdueCount: number;
  pausedCount: number;
  completedCount: number;
}

export async function getRolesOverviewForUser(actorId: string) {
  const entries = await getVisibleCirclesForUser(actorId);
  const circleMap = new Map(entries.map((e) => [e.circle.id, e]));
  const viewableIds = entries
    .filter((e) => e.permissions.canView)
    .map((e) => e.circle.id);

  if (viewableIds.length === 0) {
    return {
      roles: [] as RoleOverviewItem[],
      teamWorkload: [] as ScopedTeamWorkloadRow[],
      manageableCircles: [] as Array<{
        id: string;
        title: string;
        kind: string;
        members: Array<{ userId: string; fullName: string }>;
      }>,
    };
  }

  const [rolesRows, usersRows, taskRows, membershipRows] = await Promise.all([
    systemDb
      .select()
      .from(circleRoles)
      .where(inArray(circleRoles.circleId, viewableIds)),
    systemDb
      .select({ id: systemUsers.id, fullName: systemUsers.fullName, isActive: systemUsers.isActive })
      .from(systemUsers),
    systemDb
      .select()
      .from(eventTasks)
      .where(and(inArray(eventTasks.eventId, viewableIds), isNull(eventTasks.deletedAt))),
    systemDb
      .select()
      .from(circleMemberships)
      .where(
        and(
          inArray(circleMemberships.circleId, viewableIds),
          isNull(circleMemberships.leftAt)
        )
      ),
  ]);

  const roleIds = rolesRows.map((r) => r.id);
  const taskIds = taskRows.map((t) => t.id);

  const [roleMemberRows, pendingReqRows] = await Promise.all([
    roleIds.length > 0
      ? systemDb
          .select()
          .from(roleMembers)
          .where(and(inArray(roleMembers.roleId, roleIds), isNull(roleMembers.leftAt)))
      : Promise.resolve([]),
    taskIds.length > 0
      ? systemDb
          .select({ taskId: taskRequests.taskId })
          .from(taskRequests)
          .where(
            and(
              inArray(taskRequests.taskId, taskIds),
              eq(taskRequests.status, "pending")
            )
          )
      : Promise.resolve([]),
  ]);

  const userMap = new Map(usersRows.map((u) => [u.id, u.fullName]));
  const pendingTaskSet = new Set(pendingReqRows.map((r) => r.taskId));
  const nowMs = Date.now();

  const visibleRoles: RoleOverviewItem[] = [];
  const workloadMap = new Map<
    string,
    {
      userId: string;
      fullName: string;
      roleTitles: Set<string>;
      activeCount: number;
      overdueCount: number;
      pausedCount: number;
      completedCount: number;
    }
  >();

  for (const r of rolesRows) {
    const scope = circleMap.get(r.circleId);
    if (!scope) continue;

    const myMemberRows = roleMemberRows.filter((rm) => rm.roleId === r.id);
    const isMyMemberRole = myMemberRows.some((rm) => rm.userId === actorId);
    const isMyMentoredRole = r.mentorId === actorId;
    const canManageCircle = scope.permissions.canManageCircle;
    const canManageRole = canManageCircle || isMyMentoredRole;

    // Strict 6-role visibility: Owners & Mentors see roles in their scope; regular members only see roles they belong to
    if (!canManageCircle && !isMyMentoredRole && !isMyMemberRole) {
      continue;
    }

    const roleTasks = taskRows.filter((t) => t.roleId === r.id);
    let inProgress = 0;
    let completed = 0;
    let unassigned = 0;
    let paused = 0;
    let overdue = 0;
    let pendingRequests = 0;

    for (const t of roleTasks) {
      if (t.status === "in_progress") inProgress += 1;
      else if (t.status === "completed") completed += 1;
      else if (t.status === "unassigned") unassigned += 1;
      else if (t.status === "paused") paused += 1;

      if (
        t.dueAt &&
        t.status !== "completed" &&
        t.status !== "cancelled" &&
        new Date(t.dueAt).getTime() < nowMs
      ) {
        overdue += 1;
      }
      if (pendingTaskSet.has(t.id)) pendingRequests += 1;
    }

    const memberStats: RoleOverviewMember[] = myMemberRows.map((rm) => {
      const mTasks = roleTasks.filter((t) => t.assigneeId === rm.userId);
      const mActive = mTasks.filter((t) => t.status === "in_progress").length;
      const mDone = mTasks.filter((t) => t.status === "completed").length;
      const mPaused = mTasks.filter((t) => t.status === "paused").length;
      const mOverdue = mTasks.filter(
        (t) =>
          t.dueAt &&
          t.status !== "completed" &&
          t.status !== "cancelled" &&
          new Date(t.dueAt).getTime() < nowMs
      ).length;

      if (canManageRole) {
        const existing = workloadMap.get(rm.userId) ?? {
          userId: rm.userId,
          fullName: userMap.get(rm.userId) ?? "",
          roleTitles: new Set<string>(),
          activeCount: 0,
          overdueCount: 0,
          pausedCount: 0,
          completedCount: 0,
        };
        existing.roleTitles.add(r.title);
        workloadMap.set(rm.userId, existing);
      }

      return {
        userId: rm.userId,
        fullName: userMap.get(rm.userId) ?? "",
        activeCount: mActive,
        completedCount: mDone,
        overdueCount: mOverdue,
        pausedCount: mPaused,
      };
    });

    const parentEntry = scope.circle.parentId
      ? circleMap.get(scope.circle.parentId)
      : undefined;

    visibleRoles.push({
      id: r.id,
      circleId: r.circleId,
      circleTitle: scope.circle.title,
      circleKind: scope.circle.kind,
      circleStatus: scope.circle.status,
      parentBitTitle: parentEntry?.circle.title ?? null,
      title: r.title,
      description: r.description,
      mentorId: r.mentorId,
      mentorName: r.mentorId ? userMap.get(r.mentorId) ?? null : null,
      members: memberStats,
      stats: {
        total: roleTasks.filter((t) => t.status !== "cancelled").length,
        inProgress,
        completed,
        unassigned,
        paused,
        overdue,
        pendingRequests,
      },
      canManageCircle,
      canManageRole,
      isMyMentoredRole,
      isMyMemberRole,
    });
  }

  // Also include all members of circles managed by the actor in workloadMap (for Owners)
  const managedCircleIds = entries
    .filter((e) => e.permissions.canManageCircle && e.circle.status === "active")
    .map((e) => e.circle.id);
  const managedCircleSet = new Set(managedCircleIds);
  const mentoredRoleSet = new Set(
    visibleRoles.filter((r) => r.isMyMentoredRole).map((r) => r.id)
  );

  if (managedCircleIds.length > 0 || mentoredRoleSet.size > 0) {
    for (const mem of membershipRows) {
      if (managedCircleSet.has(mem.circleId) && !workloadMap.has(mem.userId)) {
        workloadMap.set(mem.userId, {
          userId: mem.userId,
          fullName: userMap.get(mem.userId) ?? "",
          roleTitles: new Set<string>(),
          activeCount: 0,
          overdueCount: 0,
          pausedCount: 0,
          completedCount: 0,
        });
      }
    }

    for (const t of taskRows) {
      if (!t.assigneeId) continue;
      const inManagedCircle = managedCircleSet.has(t.eventId);
      const inMentoredRole = Boolean(t.roleId && mentoredRoleSet.has(t.roleId));
      if (!inManagedCircle && !inMentoredRole) continue;

      const row = workloadMap.get(t.assigneeId) ?? {
        userId: t.assigneeId,
        fullName: userMap.get(t.assigneeId) ?? "",
        roleTitles: new Set<string>(),
        activeCount: 0,
        overdueCount: 0,
        pausedCount: 0,
        completedCount: 0,
      };
      if (t.status === "in_progress") row.activeCount += 1;
      else if (t.status === "paused") row.pausedCount += 1;
      else if (t.status === "completed") row.completedCount += 1;
      if (
        t.dueAt &&
        t.status !== "completed" &&
        t.status !== "cancelled" &&
        new Date(t.dueAt).getTime() < nowMs
      ) {
        row.overdueCount += 1;
      }
      workloadMap.set(t.assigneeId, row);
    }
  }

  const teamWorkload: ScopedTeamWorkloadRow[] = Array.from(workloadMap.values())
    .map((w) => ({
      userId: w.userId,
      fullName: w.fullName,
      roleTitles: Array.from(w.roleTitles),
      activeCount: w.activeCount,
      overdueCount: w.overdueCount,
      pausedCount: w.pausedCount,
      completedCount: w.completedCount,
    }))
    .sort((a, b) => b.activeCount + b.overdueCount - (a.activeCount + a.overdueCount));

  const manageableCircles = entries
    .filter(
      (e) =>
        (e.permissions.canManageCircle || (e.isMember && e.mentoredRoleIds.length > 0)) &&
        e.circle.status === "active" &&
        (e.circle.kind === "event" || (e.permissions.canManageCircle && (e.circle.kind === "bit" || e.circle.kind === "workgroup")))
    )
    .map((e) => {
      const circleMems = membershipRows
        .filter((m) => m.circleId === e.circle.id && m.userId !== e.circle.ownerId && usersRows.some(u => u.id === m.userId && u.isActive))
        .map((m) => ({
          userId: m.userId,
          fullName: userMap.get(m.userId) ?? "",
        }));

      return {
        id: e.circle.id,
        title: e.circle.title,
        kind: e.circle.kind,
        canChooseMentor: e.permissions.canManageCircle,
        members: circleMems,
      };
    });

  return { roles: visibleRoles, teamWorkload, manageableCircles };
}
