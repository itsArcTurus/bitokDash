import { and, desc, eq, inArray, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { bitMemberships, bits, tags, tasks, taskTags, users } from "@/db/schema";
import { OVERLOAD_THRESHOLDS, type BitRole, type TaskStatus } from "../constants";
import { formatJalali } from "../jalali";
import type { EffectivePermissions } from "../permissions";
import type {
  GroundedBit,
  GroundedContext,
  GroundedMember,
  LoadLevel,
} from "./types";

export type {
  LoadLevel,
  GroundedBit,
  GroundedMember,
  GroundedContext,
} from "./types";

export const MAX_SCOPED_TASK_ITEMS = 25;
export const MAX_SCOPED_TASK_CHARS = 1200;
export const MAX_GROUNDED_MEMBERS = 30;
export const DEFAULT_DEADLINE_DAYS = 60;
export const MIN_DEADLINE_DAYS = 1;
export const MAX_DEADLINE_DAYS = 180;

const MAX_BIT_DESCRIPTION_CHARS = 120;
const MAX_ASSOC_DESCRIPTION_CHARS = 240;
const MAX_TASK_TITLE_CHARS = 80;

export interface ContextMemberInput {
  id: string;
  fullName: string;
  bitRoles: Array<{
    bitId: string;
    bitName: string;
    role: BitRole;
  }>;
  activeTaskCount?: number;
  loadLevel?: LoadLevel;
}

export interface ContextTaskInput {
  id?: string;
  title: string;
  bitId: string;
  bitName?: string;
  status: TaskStatus | string;
  deletedAt?: string | null;
  assigneeName?: string | null;
  tagIds?: string[];
}

export interface CompactContextInput {
  associationName: string;
  associationDescription?: string;
  primaryBit: GroundedBit;
  allBits: GroundedBit[];
  permissions?: Pick<EffectivePermissions, "isSecretary" | "coordinatedBitIds">;
  members?: ContextMemberInput[];
  tasks?: ContextTaskInput[];
  tagId?: string | null;
  eventTagName?: string;
  eventTagBitId?: string | null;
  targetDeadline?: string | null;
  now?: Date;
}

function truncateText(value: string, maxChars: number): string {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxChars) return normalized;
  return `${normalized.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`;
}

export function isBitMediaName(name: string): boolean {
  const normalized = name.trim().toLowerCase().replace(/[\s_-]+/g, "");
  return normalized === "bitmedia";
}

export function hasBitMediaInBits(
  allBits: Array<Pick<GroundedBit, "name">>
): boolean {
  return allBits.some((b) => isBitMediaName(b.name));
}

export function computeLoadLevel(activeTaskCount: number): LoadLevel {
  if (activeTaskCount >= OVERLOAD_THRESHOLDS.activeTasks) return "heavy";
  if (activeTaskCount >= 3) return "moderate";
  return "light";
}

export function computeMaxDeadlineDays(
  targetDeadline?: string | null,
  now: Date = new Date()
): number {
  if (!targetDeadline || !targetDeadline.trim()) {
    return DEFAULT_DEADLINE_DAYS;
  }
  const target = new Date(targetDeadline);
  if (Number.isNaN(target.getTime())) {
    return DEFAULT_DEADLINE_DAYS;
  }
  const diffDays = Math.ceil(
    (target.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)
  );
  return Math.max(MIN_DEADLINE_DAYS, Math.min(MAX_DEADLINE_DAYS, diffDays));
}

function resolveEventScope(input: {
  tagId?: string | null;
  eventTagName?: string;
  eventTagBitId?: string | null;
}): GroundedContext["eventScope"] {
  if (!input.tagId && !input.eventTagName) {
    return "unspecified";
  }
  if (input.eventTagBitId) {
    return "bit_event";
  }
  if (input.eventTagBitId === null) {
    return "association_event";
  }
  return "unspecified";
}

function buildGroundedMembers(
  rawMembers: ContextMemberInput[],
  permissions: Pick<EffectivePermissions, "isSecretary" | "coordinatedBitIds">,
  primaryBitId: string,
  bitMediaIds: Set<string>
): GroundedMember[] {
  const coordSet = new Set(permissions.coordinatedBitIds);
  if (!permissions.isSecretary && coordSet.size === 0) {
    return [];
  }

  const visibleMembers: GroundedMember[] = [];
  for (const m of rawMembers) {
    const allowedRoles = permissions.isSecretary
      ? m.bitRoles
      : m.bitRoles.filter((r) => coordSet.has(r.bitId));

    if (allowedRoles.length === 0) continue;

    const loadLevel =
      typeof m.activeTaskCount === "number"
        ? computeLoadLevel(m.activeTaskCount)
        : (m.loadLevel ?? "light");

    visibleMembers.push({
      id: m.id,
      fullName: m.fullName.trim(),
      bitRoles: allowedRoles,
      loadLevel,
    });
  }

  const roleWeight: Record<BitRole, number> = {
    member: 0,
    coordinator: 1,
    mentor: 2,
  };

  visibleMembers.sort((a, b) => {
    const aPrimary = a.bitRoles.some((r) => r.bitId === primaryBitId) ? 0 : 1;
    const bPrimary = b.bitRoles.some((r) => r.bitId === primaryBitId) ? 0 : 1;
    if (aPrimary !== bPrimary) return aPrimary - bPrimary;

    const aMedia = a.bitRoles.some((r) => bitMediaIds.has(r.bitId)) ? 0 : 1;
    const bMedia = b.bitRoles.some((r) => bitMediaIds.has(r.bitId)) ? 0 : 1;
    if (aMedia !== bMedia) return aMedia - bMedia;

    const aRole = Math.min(...a.bitRoles.map((r) => roleWeight[r.role]));
    const bRole = Math.min(...b.bitRoles.map((r) => roleWeight[r.role]));
    if (aRole !== bRole) return aRole - bRole;

    return a.fullName.localeCompare(b.fullName, "fa");
  });

  return visibleMembers.slice(0, MAX_GROUNDED_MEMBERS);
}

function buildScopedTasks(
  rawTasks: ContextTaskInput[],
  primaryBit: GroundedBit,
  bitNameMap: Map<string, string>,
  tagId?: string | null
): { existingTaskTitles: string[]; scopedTaskSummaryLines: string[] } {
  const activeTasks = rawTasks.filter(
    (t) => !t.deletedAt && t.status !== "cancelled" && t.title.trim().length > 0
  );

  const seenKeys = new Set<string>();
  const prioritized: Array<{ task: ContextTaskInput; isTagTask: boolean }> = [];

  if (tagId) {
    for (const t of activeTasks) {
      if (t.tagIds?.includes(tagId)) {
        const key = t.id ?? `tag:${t.bitId}:${t.title.trim()}`;
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          prioritized.push({ task: t, isTagTask: true });
        }
      }
    }
  }

  for (const t of activeTasks) {
    if (t.bitId === primaryBit.id) {
      const key = t.id ?? `bit:${t.bitId}:${t.title.trim()}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        prioritized.push({ task: t, isTagTask: false });
      }
    }
  }

  const existingTaskTitles: string[] = [];
  const scopedTaskSummaryLines: string[] = [];
  let totalChars = 0;

  for (const { task, isTagTask } of prioritized) {
    if (scopedTaskSummaryLines.length >= MAX_SCOPED_TASK_ITEMS) break;

    const cleanTitle = truncateText(task.title, MAX_TASK_TITLE_CHARS);
    // Shared tagId tasks expose raw title ONLY (no assignee, no status, no workload, no cross-bit name)
    const line = isTagTask
      ? cleanTitle
      : `[${task.bitName || bitNameMap.get(task.bitId) || primaryBit.name}] ${truncateText(cleanTitle, 64)} (${task.status})`;

    const separatorLen = scopedTaskSummaryLines.length > 0 ? 1 : 0;
    if (totalChars + separatorLen + line.length > MAX_SCOPED_TASK_CHARS) {
      break;
    }

    totalChars += separatorLen + line.length;
    scopedTaskSummaryLines.push(line);
    existingTaskTitles.push(task.title.trim());
  }

  return { existingTaskTitles, scopedTaskSummaryLines };
}

/**
 * Pure context compaction and RBAC filtering function for AI goal decomposition.
 * Enforces member/workload RBAC scope, shared-tag anonymization, and strict token budgets.
 */
export function compactContextData(input: CompactContextInput): GroundedContext {
  const now = input.now ?? new Date();
  const permissions = input.permissions ?? {
    isSecretary: false,
    coordinatedBitIds: [input.primaryBit.id],
  };

  const compactBits: GroundedBit[] = (
    input.allBits.length > 0 ? input.allBits : [input.primaryBit]
  ).map((b) => ({
    id: b.id,
    name: b.name.trim(),
    description: truncateText(b.description || "", MAX_BIT_DESCRIPTION_CHARS),
  }));

  if (!compactBits.some((b) => b.id === input.primaryBit.id)) {
    compactBits.unshift({
      id: input.primaryBit.id,
      name: input.primaryBit.name.trim(),
      description: truncateText(
        input.primaryBit.description || "",
        MAX_BIT_DESCRIPTION_CHARS
      ),
    });
  }

  const primaryBit =
    compactBits.find((b) => b.id === input.primaryBit.id) ?? {
      id: input.primaryBit.id,
      name: input.primaryBit.name.trim(),
      description: truncateText(
        input.primaryBit.description || "",
        MAX_BIT_DESCRIPTION_CHARS
      ),
    };

  const bitNameMap = new Map(compactBits.map((b) => [b.id, b.name]));
  const bitMediaIds = new Set(
    compactBits.filter((b) => isBitMediaName(b.name)).map((b) => b.id)
  );

  const members = buildGroundedMembers(
    input.members ?? [],
    permissions,
    primaryBit.id,
    bitMediaIds
  );

  const { existingTaskTitles, scopedTaskSummaryLines } = buildScopedTasks(
    input.tasks ?? [],
    primaryBit,
    bitNameMap,
    input.tagId
  );

  return {
    associationName: input.associationName.trim(),
    associationDescription: truncateText(
      input.associationDescription || "",
      MAX_ASSOC_DESCRIPTION_CHARS
    ),
    primaryBit,
    allBits: compactBits,
    hasBitMedia: hasBitMediaInBits(compactBits),
    ...(input.eventTagName ? { eventTagName: input.eventTagName.trim() } : {}),
    eventScope: resolveEventScope({
      tagId: input.tagId,
      eventTagName: input.eventTagName,
      eventTagBitId: input.eventTagBitId,
    }),
    todayIso: now.toISOString().slice(0, 10),
    todayJalali: formatJalali(now, "long"),
    maxDeadlineDays: computeMaxDeadlineDays(input.targetDeadline, now),
    members,
    existingTaskTitles,
    scopedTaskSummaryLines,
  };
}

/**
 * Loads RBAC-scoped bits, members, active term load levels, tag metadata,
 * and anti-duplication task memory from SQLite/Turso via Drizzle.
 */
export async function buildDecomposeContextFromDb(opts: {
  associationId: string;
  associationName: string;
  associationDescription: string;
  termId: string | null;
  permissions: EffectivePermissions;
  bit: GroundedBit;
  tagId?: string | null;
  targetDeadline?: string | null;
}): Promise<GroundedContext> {
  const canLoadMembers =
    opts.permissions.isSecretary ||
    opts.permissions.coordinatedBitIds.length > 0;

  const [assocBits, tagRow, memberRoleRows, tagTaskRows, bitTaskRows] =
    await Promise.all([
      db
        .select({
          id: bits.id,
          name: bits.name,
          description: bits.description,
        })
        .from(bits)
        .where(
          and(
            eq(bits.associationId, opts.associationId),
            eq(bits.isArchived, false)
          )
        ),
      opts.tagId
        ? db
            .select({
              id: tags.id,
              name: tags.name,
              bitId: tags.bitId,
            })
            .from(tags)
            .where(
              and(
                eq(tags.id, opts.tagId),
                eq(tags.associationId, opts.associationId)
              )
            )
            .then((rows) => rows[0] ?? null)
        : Promise.resolve(null),
      canLoadMembers
        ? db
            .select({
              userId: users.id,
              fullName: users.fullName,
              bitId: bitMemberships.bitId,
              bitName: bits.name,
              role: bitMemberships.role,
            })
            .from(bitMemberships)
            .innerJoin(bits, eq(bits.id, bitMemberships.bitId))
            .innerJoin(users, eq(users.id, bitMemberships.userId))
            .where(
              and(
                eq(bits.associationId, opts.associationId),
                eq(bits.isArchived, false),
                !opts.permissions.isSecretary
                  ? inArray(
                      bitMemberships.bitId,
                      opts.permissions.coordinatedBitIds
                    )
                  : undefined
              )
            )
        : Promise.resolve([]),
      opts.tagId
        ? db
            .select({
              id: tasks.id,
              title: tasks.title,
              bitId: tasks.bitId,
              status: tasks.status,
            })
            .from(tasks)
            .innerJoin(taskTags, eq(taskTags.taskId, tasks.id))
            .where(
              and(
                eq(tasks.associationId, opts.associationId),
                opts.termId ? eq(tasks.termId, opts.termId) : undefined,
                eq(taskTags.tagId, opts.tagId),
                isNull(tasks.deletedAt),
                ne(tasks.status, "cancelled")
              )
            )
            .orderBy(desc(tasks.updatedAt))
            .limit(MAX_SCOPED_TASK_ITEMS)
        : Promise.resolve([]),
      db
        .select({
          id: tasks.id,
          title: tasks.title,
          bitId: tasks.bitId,
          status: tasks.status,
        })
        .from(tasks)
        .where(
          and(
            eq(tasks.associationId, opts.associationId),
            opts.termId ? eq(tasks.termId, opts.termId) : undefined,
            eq(tasks.bitId, opts.bit.id),
            isNull(tasks.deletedAt),
            ne(tasks.status, "cancelled")
          )
        )
        .orderBy(desc(tasks.updatedAt))
        .limit(MAX_SCOPED_TASK_ITEMS),
    ]);

  const authorizedUserIds = Array.from(
    new Set(memberRoleRows.map((r) => r.userId))
  );

  const activeCountRows =
    authorizedUserIds.length > 0
      ? await db
          .select({
            assigneeId: tasks.assigneeId,
            activeCount: sql<number>`count(*)`,
          })
          .from(tasks)
          .where(
            and(
              eq(tasks.associationId, opts.associationId),
              opts.termId ? eq(tasks.termId, opts.termId) : undefined,
              isNull(tasks.deletedAt),
              inArray(tasks.status, [
                "in_progress",
                "blocked",
                "pause_requested",
              ]),
              isNotNull(tasks.assigneeId),
              inArray(tasks.assigneeId, authorizedUserIds)
            )
          )
          .groupBy(tasks.assigneeId)
      : [];

  const activeCountByUser = new Map<string, number>();
  for (const row of activeCountRows) {
    if (row.assigneeId) {
      activeCountByUser.set(row.assigneeId, Number(row.activeCount) || 0);
    }
  }

  const memberMap = new Map<string, ContextMemberInput>();
  for (const row of memberRoleRows) {
    let entry = memberMap.get(row.userId);
    if (!entry) {
      entry = {
        id: row.userId,
        fullName: row.fullName,
        bitRoles: [],
        activeTaskCount: activeCountByUser.get(row.userId) ?? 0,
      };
      memberMap.set(row.userId, entry);
    }
    if (!entry.bitRoles.some((r) => r.bitId === row.bitId)) {
      entry.bitRoles.push({
        bitId: row.bitId,
        bitName: row.bitName,
        role: row.role,
      });
    }
  }

  const mergedTasks = new Map<string, ContextTaskInput>();
  for (const row of tagTaskRows) {
    mergedTasks.set(row.id, {
      id: row.id,
      title: row.title,
      bitId: row.bitId,
      status: row.status,
      deletedAt: null,
      tagIds: opts.tagId ? [opts.tagId] : [],
    });
  }
  for (const row of bitTaskRows) {
    const existing = mergedTasks.get(row.id);
    if (!existing) {
      mergedTasks.set(row.id, {
        id: row.id,
        title: row.title,
        bitId: row.bitId,
        status: row.status,
        deletedAt: null,
        tagIds: [],
      });
    }
  }

  return compactContextData({
    associationName: opts.associationName,
    associationDescription: opts.associationDescription,
    primaryBit: opts.bit,
    allBits: assocBits,
    permissions: opts.permissions,
    members: Array.from(memberMap.values()),
    tasks: Array.from(mergedTasks.values()),
    tagId: tagRow?.id ?? null,
    eventTagName: tagRow?.name,
    eventTagBitId: tagRow ? tagRow.bitId : undefined,
    targetDeadline: opts.targetDeadline,
  });
}
