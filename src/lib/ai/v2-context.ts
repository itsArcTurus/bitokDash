import { and, eq, inArray, isNull } from "drizzle-orm";
import { systemDb } from "@/db/system-db";
import {
  circleMemberships,
  circleRoles,
  circles,
  eventTasks,
  systemAiSettings,
  systemUsers,
} from "@/db/system-schema";
import type { AiConfigOverride, GroundedBit, GroundedContext } from "./types";
import { compactContextData } from "./context-builder";
import {
  getAssociationRoot,
  getCircleChain,
  isSystemSecretary,
} from "../system-permissions";
import { isAncestorOwner } from "../system-rules";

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
      systemDb
        .select({
          id: eventTasks.id,
          eventId: eventTasks.eventId,
          title: eventTasks.title,
          status: eventTasks.status,
        })
        .from(eventTasks)
        .where(
          targetCircle.kind === "event" || targetCircle.kind === "workgroup"
            ? eq(eventTasks.eventId, targetCircle.id)
            : inArray(eventTasks.eventId, scopeCircleIds)
        ),
      systemDb
        .select({
          assigneeId: eventTasks.assigneeId,
          status: eventTasks.status,
        })
        .from(eventTasks)
        .where(inArray(eventTasks.status, ["in_progress", "paused"])),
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

  return {
    context,
    isSecretary: isSec,
    coordinatedBitIds: effectiveScopeBitIds,
  };
}

export async function buildV2CommandContext(actorId: string) {
  const [allCircles, activeUsers, memberships, isSec] = await Promise.all([
    systemDb.select().from(circles),
    systemDb
      .select({ id: systemUsers.id, fullName: systemUsers.fullName })
      .from(systemUsers)
      .where(eq(systemUsers.isActive, true)),
    systemDb
      .select({ circleId: circleMemberships.circleId, userId: circleMemberships.userId })
      .from(circleMemberships)
      .where(isNull(circleMemberships.leftAt)),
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
  for (const c of allCircles) {
    if (isSec || memberSet.has(c.id)) {
      visibleCircleIds.add(c.id);
      continue;
    }
    const ancestors = [];
    let pid = c.parentId;
    while (pid) {
      const p = circleMap.get(pid);
      if (!p) break;
      ancestors.push(p);
      pid = p.parentId;
    }
    if (isAncestorOwner(actorId, c, ancestors)) {
      visibleCircleIds.add(c.id);
    }
  }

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
    bits,
    members: activeUsers.filter((u) => scopedUserIds.has(u.id)),
    tags: events,
  };
}
