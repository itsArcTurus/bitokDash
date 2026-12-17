import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { bits, tagMembers, tagMentors, tags, tasks, taskTags, users } from "@/db/schema";
import { getAuthedContextWithPerms, jsonErr, jsonOk } from "@/lib/api-helpers";
import { logAudit } from "@/lib/audit";

const CreateTagSchema = z.object({
  name: z.string().trim().min(2).max(50),
  bitId: z.string().nullable().optional().default(null),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional().default("#0D9488"),
  description: z.string().trim().max(240).optional().default(""),
  targetDate: z.string().nullable().optional().default(null),
  mentorIds: z.array(z.string()).optional().default([]),
  memberIds: z.array(z.string()).optional().default([]),
});

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const ctx = await getAuthedContextWithPerms(searchParams.get("termId"));
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);

  const assocTags = await db
    .select()
    .from(tags)
    .where(eq(tags.associationId, ctx.association.id))
    .orderBy(desc(tags.createdAt));

  const assocBits = await db
    .select()
    .from(bits)
    .where(eq(bits.associationId, ctx.association.id));
  const bitMap = new Map(assocBits.map((b) => [b.id, b]));

  const termTasks = ctx.activeTerm
    ? await db
        .select()
        .from(tasks)
        .where(
          and(
            eq(tasks.associationId, ctx.association.id),
            eq(tasks.termId, ctx.activeTerm.id),
            isNull(tasks.deletedAt)
          )
        )
    : [];

  const taskMap = new Map(termTasks.map((t) => [t.id, t]));
  const allLinks = await db.select().from(taskTags);

  const tagIds = assocTags.map((t) => t.id);
  let mentorRows: Array<{
    tagId: string;
    id: string;
    fullName: string;
    avatarColor: string;
  }> = [];
  let memberRows: Array<{
    tagId: string;
    id: string;
    fullName: string;
    avatarColor: string;
  }> = [];
  if (tagIds.length > 0) {
    try {
      [mentorRows, memberRows] = await Promise.all([
        db
          .select({
            tagId: tagMentors.tagId,
            id: users.id,
            fullName: users.fullName,
            avatarColor: users.avatarColor,
          })
          .from(tagMentors)
          .innerJoin(users, eq(users.id, tagMentors.userId))
          .where(inArray(tagMentors.tagId, tagIds)),
        db
          .select({
            tagId: tagMembers.tagId,
            id: users.id,
            fullName: users.fullName,
            avatarColor: users.avatarColor,
          })
          .from(tagMembers)
          .innerJoin(users, eq(users.id, tagMembers.userId))
          .where(inArray(tagMembers.tagId, tagIds))
          .catch(() => []),
      ]);
    } catch {
      mentorRows = [];
      memberRows = [];
    }
  }

  const enriched = assocTags.map((tag) => {
    const linkedTasks = allLinks
      .filter((l) => l.tagId === tag.id)
      .map((l) => taskMap.get(l.taskId))
      .filter((t): t is NonNullable<typeof t> => Boolean(t));

    const completed = linkedTasks.filter((t) => t.status === "completed").length;
    const cancelled = linkedTasks.filter((t) => t.status === "cancelled").length;
    const denom = linkedTasks.length - cancelled;
    const participatingBitIds = Array.from(new Set(linkedTasks.map((t) => t.bitId)));
    const mentors = mentorRows
      .filter((m) => m.tagId === tag.id)
      .map(({ id, fullName, avatarColor }) => ({ id, fullName, avatarColor }));
    const teamMembers = memberRows
      .filter((m) => m.tagId === tag.id)
      .map(({ id, fullName, avatarColor }) => ({ id, fullName, avatarColor }));

    return {
      ...tag,
      bitName: tag.bitId ? bitMap.get(tag.bitId)?.name ?? null : null,
      mentors,
      teamMembers,
      participatingBits: participatingBitIds
        .map((id) => bitMap.get(id))
        .filter(Boolean),
      stats: {
        total: linkedTasks.length,
        completed,
        active: linkedTasks.filter(
          (t) =>
            t.status === "in_progress" ||
            t.status === "pause_requested" ||
            t.status === "blocked"
        ).length,
        blocked: linkedTasks.filter((t) => t.status === "blocked").length,
        progress: denom <= 0 ? 0 : Math.round((completed / denom) * 100),
      },
    };
  });

  return jsonOk({ tags: enriched });
}

export async function POST(req: Request) {
  const ctx = await getAuthedContextWithPerms();
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);

  const body = await req.json();
  const parsed = CreateTagSchema.safeParse(body);
  if (!parsed.success) return jsonErr("اطلاعات تگ معتبر نیست.", 400);

  if (!ctx.permissions.canManageTags(parsed.data.bitId)) {
    return jsonErr(
      "شما فقط می‌توانید برای بیت‌های تحت سرپرستی خودتان تگ بسازید.",
      403
    );
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await db.insert(tags).values({
    id,
    associationId: ctx.association.id,
    bitId: parsed.data.bitId,
    name: parsed.data.name,
    color: parsed.data.color,
    description: parsed.data.description,
    targetDate: parsed.data.targetDate,
    createdAt: now,
  });

  const uniqueMentorIds = Array.from(new Set(parsed.data.mentorIds.filter(Boolean)));
  if (uniqueMentorIds.length > 0) {
    await db.insert(tagMentors).values(
      uniqueMentorIds.map((userId) => ({
        tagId: id,
        userId,
        assignedAt: now,
      }))
    );
  }

  const uniqueMemberIds = Array.from(new Set(parsed.data.memberIds.filter(Boolean)));
  if (uniqueMemberIds.length > 0) {
    await db.insert(tagMembers).values(
      uniqueMemberIds.map((userId) => ({
        tagId: id,
        userId,
        addedAt: now,
      }))
    );
  }

  await logAudit({
    associationId: ctx.association.id,
    actorId: ctx.user.id,
    entityType: "tag",
    entityId: id,
    action: "tag.created",
    metadata: { name: parsed.data.name, bitId: parsed.data.bitId },
  });

  return jsonOk({ id, name: parsed.data.name }, 201);
}
