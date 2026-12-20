import { and, eq, inArray, isNull } from "drizzle-orm";
import { systemDb } from "@/db/system-db";
import {
  circleMemberships,
  circleRoles,
  circles,
  systemAiSettings,
  systemUsers,
} from "@/db/system-schema";
import type {
  AiConfigOverride,
  AskAiContext,
  AskAiRoleSummary,
  AskAiTabKey,
  GroundedBit,
  GroundedContext,
} from "./types";
import { compactContextData, computeLoadLevel } from "./context-builder";
import { normalizePersianText } from "./validator";
import { historicalExamplesFor } from "./historical-examples";
import { formatJalali } from "../jalali";
import { listCollaborationsForUser } from "../system-collaborations";
import { listMeetingsForUser } from "../system-meetings";
import { listStandaloneTasksForUser } from "../standalone-tasks";
import {
  getAssociationRoot,
  getCircleChain,
  getCirclePermissions,
  getVisibleCirclesForUser,
  isSystemSecretary,
} from "../system-permissions";
import { isAncestorOwner } from "../system-rules";
import { listRequestsForUser, listTasksForUser } from "../system-tasks";

export async function getV2AiConfigOverride(): Promise<AiConfigOverride | undefined> {
  try {
    const [row] = await systemDb.select().from(systemAiSettings).limit(1);
    if (!row?.apiKey?.trim()) return undefined;
    return {
      provider: row.provider,
      apiKey: row.apiKey,
      baseUrl: row.baseUrl,
      model: row.model,
    };
  } catch {
    return undefined;
  }
}

export async function buildDecomposeContextFromV2Db(opts: {
  actorId: string;
  circleId: string;
  goal?: string;
  targetDueAt?: string | null;
}): Promise<{
  context: GroundedContext;
  isSecretary: boolean;
  coordinatedBitIds: string[];
}> {
  const [root, chain, isSec, allCircles, activeUsers] = await Promise.all([
    getAssociationRoot(),
    getCircleChain(opts.circleId),
    isSystemSecretary(opts.actorId),
    systemDb.select().from(circles),
    systemDb
      .select({ id: systemUsers.id, fullName: systemUsers.fullName })
      .from(systemUsers)
      .where(eq(systemUsers.isActive, true)),
  ]);

  if (!chain) throw new Error("دایره یا ایونت انتخاب‌شده یافت نشد.");

  const targetCircle = chain.circle;
  const bitCircles = allCircles.filter((c) => c.kind === "bit" && c.status === "active");
  const allBits: GroundedBit[] = bitCircles.map((b) => ({
    id: b.id,
    name: b.title,
    description: b.description,
  }));

  // Determine the primary bit (if target is a bit or an event under a bit, else association root)
  const ancestorBit =
    targetCircle.kind === "bit"
      ? targetCircle
      : chain.ancestors.find((a) => a.kind === "bit");

  const primaryBit: GroundedBit = ancestorBit
    ? {
        id: ancestorBit.id,
        name: ancestorBit.title,
        description: ancestorBit.description,
      }
    : {
        id: root?.id ?? targetCircle.id,
        name: root?.title ?? targetCircle.title,
        description: root?.description ?? targetCircle.description,
      };

  const circleMap = new Map(allCircles.map((c) => [c.id, c]));
  const coordinatedBitIds = isSec
    ? bitCircles.map((b) => b.id)
    : bitCircles
        .filter((b) => {
          const bChain = [];
          let pid = b.parentId;
          while (pid) {
            const p = circleMap.get(pid);
            if (!p) break;
            bChain.push(p);
            pid = p.parentId;
          }
          return isAncestorOwner(opts.actorId, b, bChain);
        })
        .map((b) => b.id);

  // If actor owns an event/workgroup directly, include its primaryBit in coordinatedBitIds
  // for member grounding ONLY if actor manages that bit or the event belongs to primaryBit.
  const canManageTarget = isAncestorOwner(opts.actorId, targetCircle, chain.ancestors);
  const effectiveScopeBitIds = isSec
    ? Array.from(new Set([primaryBit.id, ...bitCircles.map((b) => b.id)]))
    : Array.from(
        new Set([
          ...coordinatedBitIds,
          ...(canManageTarget ? [primaryBit.id] : []),
        ])
      );

  const scopeCircleIds = Array.from(
    new Set([targetCircle.id, ...effectiveScopeBitIds])
  );

  const [memberships, roles, existingTasksRows, activeCountRows] =
    await Promise.all([
      scopeCircleIds.length > 0
        ? systemDb
            .select({
              circleId: circleMemberships.circleId,
              userId: circleMemberships.userId,
            })
            .from(circleMemberships)
            .where(
              and(
                inArray(circleMemberships.circleId, scopeCircleIds),
                isNull(circleMemberships.leftAt)
              )
            )
        : Promise.resolve([]),
      scopeCircleIds.length > 0
        ? systemDb
            .select({
              circleId: circleRoles.circleId,
              mentorId: circleRoles.mentorId,
            })
            .from(circleRoles)
            .where(inArray(circleRoles.circleId, scopeCircleIds))
        : Promise.resolve([]),
      listTasksForUser(opts.actorId).then(rows=>rows.filter(t=>scopeCircleIds.includes(t.eventId))),
      listTasksForUser(opts.actorId,{scope:"managed"}).then(rows=>rows.filter(t=>scopeCircleIds.includes(t.eventId)&&["in_progress","paused"].includes(t.status))),
    ]);

  const activeUserMap = new Map(activeUsers.map((u) => [u.id, u.fullName]));
  const loadCountMap = new Map<string, number>();
  for (const row of activeCountRows) {
    if (!row.assigneeId) continue;
    loadCountMap.set(row.assigneeId, (loadCountMap.get(row.assigneeId) ?? 0) + 1);
  }

  const mentorSet = new Set(
    roles.map((r) => r.mentorId).filter((id): id is string => Boolean(id))
  );

  const memberRolesByUser = new Map<
    string,
    Array<{ bitId: string; bitName: string; role: "coordinator" | "mentor" | "member" }>
  >();

  const bitNameById = new Map(allBits.map((b) => [b.id, b.name]));
  bitNameById.set(primaryBit.id, primaryBit.name);

  for (const m of memberships) {
    if (!activeUserMap.has(m.userId)) continue;
    const mappedBitId =
      m.circleId === targetCircle.id ? primaryBit.id : m.circleId;
    const bitName = bitNameById.get(mappedBitId) ?? primaryBit.name;
    const circleObj = circleMap.get(m.circleId);
    const role: "coordinator" | "mentor" | "member" =
      circleObj?.ownerId === m.userId
        ? "coordinator"
        : mentorSet.has(m.userId)
          ? "mentor"
          : "member";

    const list = memberRolesByUser.get(m.userId) ?? [];
    if (!list.some((r) => r.bitId === mappedBitId && r.role === role)) {
      list.push({ bitId: mappedBitId, bitName, role });
      memberRolesByUser.set(m.userId, list);
    }
  }

  const compactMembers = Array.from(memberRolesByUser.entries()).map(
    ([userId, bitRoles]) => ({
      id: userId,
      fullName: activeUserMap.get(userId) ?? "",
      bitRoles,
      activeTaskCount: loadCountMap.get(userId) ?? 0,
    })
  );

  const isEventCircle =
    targetCircle.kind === "event" || targetCircle.kind === "workgroup";

  const context = compactContextData({
    associationName: root?.title ?? "انجمن علمی مهندسی کامپیوتر",
    associationDescription: root?.description ?? "",
    primaryBit,
    allBits: allBits.length > 0 ? allBits : [primaryBit],
    permissions: {
      isSecretary: isSec,
      coordinatedBitIds: effectiveScopeBitIds,
    },
    members: compactMembers,
    tasks: existingTasksRows.map((t) => ({
      id: t.id,
      title: t.title,
      bitId: primaryBit.id,
      bitName: primaryBit.name,
      status: t.status,
      tagIds: isEventCircle ? [targetCircle.id] : [],
    })),
    tagId: isEventCircle ? targetCircle.id : null,
    eventTagName: isEventCircle ? targetCircle.title : undefined,
    eventTagBitId: ancestorBit?.id ?? null,
    targetDeadline: opts.targetDueAt ?? null,
  });

  if (ancestorBit?.status === "active" && (await getCirclePermissions(opts.actorId, ancestorBit.id))?.canView) {
    context.historicalExamples = historicalExamplesFor(
      [ancestorBit.slug], [opts.goal, isEventCircle ? targetCircle.title : ""].join(" ")
    );
  }
  return {
    context,
    isSecretary: isSec,
    coordinatedBitIds: effectiveScopeBitIds,
  };
}

export async function buildV2CommandContext(actorId: string) {
  const [allCircles, activeUsers, memberships, mentoredRoles, isSec] = await Promise.all([
    systemDb.select().from(circles),
    systemDb
      .select({ id: systemUsers.id, fullName: systemUsers.fullName })
      .from(systemUsers)
      .where(eq(systemUsers.isActive, true)),
    systemDb
      .select({ circleId: circleMemberships.circleId, userId: circleMemberships.userId })
      .from(circleMemberships)
      .where(isNull(circleMemberships.leftAt)),
    systemDb
      .select({ circleId: circleRoles.circleId })
      .from(circleRoles)
      .where(eq(circleRoles.mentorId, actorId)),
    isSystemSecretary(actorId),
  ]);

  const bits: GroundedBit[] = allCircles
    .filter((c) => c.kind === "bit" && c.status === "active")
    .map((b) => ({ id: b.id, name: b.title, description: b.description }));

  const memberSet = new Set(
    memberships
      .filter((m) => m.userId === actorId)
      .map((m) => m.circleId)
  );

  const circleMap = new Map(allCircles.map((c) => [c.id, c]));
  const visibleCircleIds = new Set<string>();
  let hasOwnedCircle = false;
  for (const c of allCircles) {
    const ancestors = [];
    let pid = c.parentId;
    while (pid) {
      const p = circleMap.get(pid);
      if (!p) break;
      ancestors.push(p);
      pid = p.parentId;
    }
    const owned = isAncestorOwner(actorId, c, ancestors);
    if (owned) hasOwnedCircle = true;
    if (isSec || memberSet.has(c.id) || owned) {
      visibleCircleIds.add(c.id);
    }
  }
  const hasMentoredRole = mentoredRoles.some((r) => memberSet.has(r.circleId));

  const events = allCircles
    .filter(
      (c) =>
        (c.kind === "event" || c.kind === "workgroup") &&
        c.status === "active" &&
        visibleCircleIds.has(c.id)
    )
    .map((ev) => ({ id: ev.id, name: ev.title }));

  const scopedUserIds = new Set<string>([actorId]);
  if (isSec) {
    for (const u of activeUsers) scopedUserIds.add(u.id);
  } else {
    for (const m of memberships) {
      if (visibleCircleIds.has(m.circleId)) scopedUserIds.add(m.userId);
    }
    for (const c of allCircles) {
      if (visibleCircleIds.has(c.id)) scopedUserIds.add(c.ownerId);
    }
  }

  return {
    canUseAi: isSec || hasOwnedCircle || hasMentoredRole,
    bits,
    members: activeUsers.filter((u) => scopedUserIds.has(u.id)),
    tags: events,
  };
}

export async function buildV2AssistantContext(opts: {
  actorId: string;
  actorFullName: string;
  focusedCircleId?: string;
  focusedBitSlug?: string;
  focusedTaskId?: string;
  activeTab?: AskAiTabKey;
  activePath?: string;
  messageHint?: string;
}): Promise<AskAiContext> {
  const now = new Date();
  const [
    isSec,
    visibleEntries,
    tasksList,
    standaloneList,
    pendingRequests,
    meetingsList,
    collabList,
    activeUsers,
    activeMemberships,
  ] = await Promise.all([
    isSystemSecretary(opts.actorId),
    getVisibleCirclesForUser(opts.actorId),
    listTasksForUser(opts.actorId),
    listStandaloneTasksForUser(opts.actorId),
    listRequestsForUser(opts.actorId, { status: "pending" }),
    listMeetingsForUser(opts.actorId, { from: now.toISOString() }),
    listCollaborationsForUser(opts.actorId),
    systemDb
      .select({ id: systemUsers.id, fullName: systemUsers.fullName })
      .from(systemUsers)
      .where(eq(systemUsers.isActive, true)),
    systemDb
      .select({ circleId: circleMemberships.circleId, userId: circleMemberships.userId })
      .from(circleMemberships)
      .where(isNull(circleMemberships.leftAt)),
  ]);

  const userMap = new Map(activeUsers.map((u) => [u.id, u.fullName]));
  const visibleMap = new Map(visibleEntries.map((v) => [v.circle.id, v]));

  // Resolve focusedBitSlug (e.g. from /bits/[slug]) to visible circleId
  let resolvedFocusedCircleId = opts.focusedCircleId;
  if (!resolvedFocusedCircleId && opts.focusedBitSlug) {
    const slugLower = opts.focusedBitSlug.trim().toLowerCase();
    const matchedBit = visibleEntries.find(
      (v) =>
        v.permissions.canView &&
        v.circle.kind === "bit" &&
        v.circle.slug?.toLowerCase() === slugLower
    );
    if (matchedBit) resolvedFocusedCircleId = matchedBit.circle.id;
  }

  // Only expose circles the actor is strictly permitted to view
  const viewableEntries = visibleEntries.filter((v) => v.permissions.canView);
  const viewableIds = viewableEntries.map((v) => v.circle.id);

  const circleRolesRows =
    viewableIds.length > 0
      ? await systemDb
          .select({
            id: circleRoles.id,
            circleId: circleRoles.circleId,
            title: circleRoles.title,
            mentorId: circleRoles.mentorId,
          })
          .from(circleRoles)
          .where(inArray(circleRoles.circleId, viewableIds))
      : [];

  // Determine concise role summary for the actor
  const ownedBitNames = viewableEntries
    .filter((v) => v.circle.kind === "bit" && v.isDirectOwner)
    .map((v) => v.circle.title);
  const ownedEventNames = viewableEntries
    .filter(
      (v) =>
        (v.circle.kind === "event" || v.circle.kind === "workgroup") &&
        v.isDirectOwner
    )
    .map((v) => v.circle.title);
  const mentoredRoleIdsSet = new Set(viewableEntries.flatMap((v) => v.mentoredRoleIds));
  const mentoredRoleNames = circleRolesRows
    .filter((r) => mentoredRoleIdsSet.has(r.id))
    .map((r) => r.title);
  const nonRootMemberCount = viewableEntries.filter(
    (v) => v.circle.kind !== "association" && v.isMember
  ).length;

  const userRoleSummary = isSec
    ? "دبیر انجمن"
    : ownedBitNames.length > 0
      ? `هد بیت (${ownedBitNames.slice(0, 2).join("، ")})`
      : ownedEventNames.length > 0
        ? `کوردینیتور رویداد (${ownedEventNames.slice(0, 2).join("، ")})`
        : mentoredRoleNames.length > 0
          ? `منتور تخصصی (${mentoredRoleNames.slice(0, 2).join("، ")})`
          : nonRootMemberCount > 0
            ? "عضو بیت / رویداد"
            : "عضو انجمن";

  const accessibleCircles = viewableEntries.map((v) => {
    const relation = v.isDirectOwner
      ? v.ownerTitle
      : v.isAncestorOwner
        ? "مدیر بالادستی"
        : v.mentoredRoleIds.length > 0
          ? "منتور"
          : v.isMember
            ? "عضو"
            : isSec
              ? "دبیر"
              : "مشاهده‌گر";
    return {
      id: v.circle.id,
      parentId: v.circle.parentId,
      slug: v.circle.slug,
      title: v.circle.title,
      kind: v.circle.kind,
      status: v.circle.status,
      ownerName: userMap.get(v.circle.ownerId) ?? "",
      canManage: v.permissions.canManageCircle,
      userRelation: relation,
    };
  });

  // Sort circles with focused one first, then active events/bits
  const sortedCircles = [...accessibleCircles].sort((a, b) => {
    const aFocus = a.id === resolvedFocusedCircleId ? 1 : 0;
    const bFocus = b.id === resolvedFocusedCircleId ? 1 : 0;
    if (aFocus !== bFocus) return bFocus - aFocus;
    const aAct = a.status === "active" ? 1 : 0;
    const bAct = b.status === "active" ? 1 : 0;
    return bAct - aAct;
  });

  // Include descendants of focused circle (e.g., all events inside a focused Bit)
  const focusedCircleScopeIds = new Set<string>();
  if (resolvedFocusedCircleId) {
    focusedCircleScopeIds.add(resolvedFocusedCircleId);
    for (const v of viewableEntries) {
      if (v.circle.parentId === resolvedFocusedCircleId) {
        focusedCircleScopeIds.add(v.circle.id);
      }
    }
  }

  const normalizedHint = normalizePersianText(opts.messageHint ?? "");
  const hintTokens = normalizedHint
    .split(" ")
    .filter((tok) => tok.length >= 3);

  const isOverdue = (dueAt: string | null, status: string) =>
    Boolean(
      dueAt &&
        dueAt < now.toISOString() &&
        status !== "completed" &&
        status !== "cancelled"
    );

  const summaryCounts = {
    totalVisibleCircles: accessibleCircles.length,
    activeEvents: accessibleCircles.filter(
      (c) => (c.kind === "event" || c.kind === "workgroup") && c.status === "active"
    ).length,
    visibleTasks: tasksList.length,
    myActiveTasks: tasksList.filter(
      (t) =>
        t.assigneeId === opts.actorId &&
        (t.status === "in_progress" || t.status === "paused")
    ).length,
    unassignedTasks: tasksList.filter((t) => t.status === "unassigned").length,
    pausedTasks: tasksList.filter((t) => t.status === "paused").length,
    overdueTasks: tasksList.filter((t) => isOverdue(t.dueAt, t.status)).length,
    pendingRequests: pendingRequests.length,
    upcomingMeetings: meetingsList.length,
    standaloneTasks: standaloneList.length,
  };

  const scoreTaskRelevance = (t: (typeof tasksList)[number]): number => {
    let score = 0;
    if (t.id === opts.focusedTaskId) score += 1000;
    if (focusedCircleScopeIds.has(t.eventId)) score += 200;
    if (hintTokens.length > 0) {
      const hay = normalizePersianText(`${t.title} ${t.eventTitle}`);
      for (const tok of hintTokens) {
        if (hay.includes(tok)) score += 80;
      }
    }
    if (t.assigneeId === opts.actorId) score += 40;
    if (t.status === "paused" || t.status === "unassigned") score += 25;
    if (isOverdue(t.dueAt, t.status)) score += 25;
    if (t.status === "in_progress") score += 10;
    return score;
  };

  const sortedTasks = [...tasksList].sort(
    (a, b) => scoreTaskRelevance(b) - scoreTaskRelevance(a)
  );

  const compactTasks = sortedTasks.slice(0, 28).map((t) => {
    const entry = visibleMap.get(t.eventId);
    const parentCircle = entry?.circle.parentId
      ? visibleMap.get(entry.circle.parentId)?.circle
      : undefined;
    const canManage = Boolean(
      entry?.permissions.canManageCircle ||
        (t.roleId && entry?.mentoredRoleIds.includes(t.roleId))
    );
    const canComplete = canManage || t.assigneeId === opts.actorId;
    const canResume = t.status === "paused" && canComplete;
    return {
      id: t.id,
      title: t.title,
      description: t.description.slice(0, 120),
      status: t.status,
      eventId: t.eventId,
      eventTitle: t.eventTitle,
      bitTitle: parentCircle?.kind === "bit" ? parentCircle.title : undefined,
      roleId: t.roleId,
      roleTitle: t.roleTitle,
      assigneeId: t.assigneeId,
      assigneeName: t.assigneeName,
      dueAt: t.dueAt,
      canManage,
      canComplete,
      canResume,
      subtasksTotal: t.subtasksTotal,
      subtasksDone: t.subtasksDone,
      sourceKind: "event" as const,
    };
  });

  // Compute active task workload ONLY for manageable tasks so we never leak other bits' workloads
  const activeLoadByUser = new Map<string, number>();
  for (const t of tasksList) {
    if (!t.assigneeId) continue;
    if (t.status !== "in_progress" && t.status !== "paused") continue;
    const entry = visibleMap.get(t.eventId);
    const canSeeLoad = Boolean(
      isSec ||
        entry?.permissions.canManageCircle ||
        (t.roleId && entry?.mentoredRoleIds.includes(t.roleId))
    );
    if (canSeeLoad) {
      activeLoadByUser.set(
        t.assigneeId,
        (activeLoadByUser.get(t.assigneeId) ?? 0) + 1
      );
    }
  }

  // Ground active members ONLY per circle where user has management or mentored-role responsibility
  const membersByCircle: AskAiContext["membersByCircle"] = {};
  const memberTargetCircleIds = new Set<string>();
  for (const entry of viewableEntries) {
    if (entry.permissions.canManageCircle || entry.mentoredRoleIds.length > 0) {
      memberTargetCircleIds.add(entry.circle.id);
    }
  }

  for (const cid of memberTargetCircleIds) {
    const entry = visibleMap.get(cid);
    const ids = new Set<string>();
    if (entry?.circle.ownerId && userMap.has(entry.circle.ownerId)) {
      ids.add(entry.circle.ownerId);
    }
    for (const m of activeMemberships) {
      if (m.circleId === cid && userMap.has(m.userId)) {
        ids.add(m.userId);
      }
    }
    membersByCircle[cid] = Array.from(ids).map((id) => {
      const count = activeLoadByUser.get(id) ?? 0;
      return {
        id,
        fullName: userMap.get(id) ?? "",
        activeCount: count,
        loadLevel: computeLoadLevel(count),
      };
    });
  }

  // Scoped roles by viewable event circle
  const rolesByEvent: Record<string, AskAiRoleSummary[]> = {};
  for (const r of circleRolesRows) {
    const entry = visibleMap.get(r.circleId);
    if (!entry) continue;
    const canManageRole = Boolean(
      entry.permissions.canManageCircle || entry.mentoredRoleIds.includes(r.id)
    );
    if (!rolesByEvent[r.circleId]) rolesByEvent[r.circleId] = [];
    rolesByEvent[r.circleId].push({
      id: r.id,
      circleId: r.circleId,
      title: r.title,
      mentorId: r.mentorId,
      mentorName: r.mentorId ? userMap.get(r.mentorId) ?? null : null,
      canManage: canManageRole,
    });
  }

  const compactStandalone = standaloneList.slice(0, 12).map((s) => ({
    id: s.id,
    title: s.title,
    bitId: s.bitId,
    bitName: s.bitTitle,
    status: s.status,
    assigneeId: s.assigneeId,
    assigneeName: s.assigneeName,
    dueAt: s.dueAt,
  }));

  const compactCollaborations = collabList.slice(0, 10).map((c) => ({
    id: c.id,
    eventId: c.eventId,
    eventTitle: c.eventTitle,
    requestingBitTitle: c.requestingBitTitle,
    providingBitTitle: c.providingBitTitle,
    mode: c.mode,
    description: c.description.slice(0, 100),
  }));

  return {
    userId: opts.actorId,
    historicalExamples: historicalExamplesFor(
      viewableEntries.filter(v => v.circle.kind === "bit" && v.circle.status === "active").map(v => v.circle.slug),
      [opts.messageHint, viewableEntries.find(v => v.circle.id === resolvedFocusedCircleId)?.circle.title].join(" ")
    ),
    userFullName: opts.actorFullName,
    isSecretary: isSec,
    userRoleSummary,
    todayIso: now.toISOString().slice(0, 10),
    todayJalali: formatJalali(now, "long"),
    activeTab: opts.activeTab,
    activePath: opts.activePath,
    focusedCircleId: resolvedFocusedCircleId,
    focusedTaskId: opts.focusedTaskId,
    summaryCounts,
    circles: sortedCircles.slice(0, 25),
    tasks: compactTasks,
    standaloneTasks: compactStandalone,
    membersByCircle,
    rolesByEvent,
    collaborations: compactCollaborations,
    pendingRequests: pendingRequests.slice(0, 15).map((r) => ({
      id: r.id,
      taskId: r.taskId,
      taskTitle: r.taskTitle,
      eventId: r.eventId,
      kind: r.kind,
      reason: r.reason.slice(0, 120),
      requesterName: r.requesterName,
      reviewerId: r.reviewerId,
    })),
    upcomingMeetings: meetingsList.slice(0, 10).map((m) => ({
      id: m.id,
      title: m.title,
      startsAt: m.startsAt,
      location: m.location,
      circleTitle: m.circleTitle,
    })),
  };
}
