import { assertWritableCircle } from "./period";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { systemDb } from "@/db/system-db";
import {
  circleMemberships,
  circles,
  collaborations,
  systemAudit,
  systemUsers,
} from "@/db/system-schema";
import { getCirclePermissions, getVisibleCirclesForUser } from "./system-permissions";
import { recordNotification } from "./system-notifications";

const timestamp = () => new Date().toISOString();

/**
 * Per §9: Inter-bit collaboration supports Model A (`outsourcing`) and
 * Model B (`mentorship`). Creating a collaboration NEVER grants official
 * membership in `providingBitId` (§9.4).
 */
export async function createCollaboration(input: {
  actorId: string;
  eventId: string;
  requestingBitId: string;
  providingBitId: string;
  mode: "outsourcing" | "mentorship";
  representativeId?: string | null;
  description: string;
}) {
  const description = input.description.trim();
  if (!description) throw new Error("شرح همکاری الزامی است.");
  if (input.requestingBitId === input.providingBitId) {
    throw new Error("بیت درخواست‌کننده و بیت ارائه‌دهنده نباید یکسان باشند.");
  }

  const [eventCircle, reqBit, provBit] = await Promise.all([
    systemDb.select().from(circles).where(eq(circles.id, input.eventId)).then((r) => r[0]),
    systemDb.select().from(circles).where(eq(circles.id, input.requestingBitId)).then((r) => r[0]),
    systemDb.select().from(circles).where(eq(circles.id, input.providingBitId)).then((r) => r[0]),
  ]);

  if (!eventCircle || (eventCircle.kind !== "event" && eventCircle.kind !== "workgroup")) {
    throw new Error("رویداد همکاری معتبر نیست.");
  }
  await assertWritableCircle(eventCircle.id);
  if (eventCircle.status !== "active") {
    throw new Error("برای رویداد غیرفعال نمی‌توان همکاری جدید ثبت کرد.");
  }
  if (!reqBit || reqBit.kind !== "bit" || !provBit || provBit.kind !== "bit") {
    throw new Error("بیت درخواست‌کننده و ارائه‌دهنده باید از نوع Bit باشند.");
  }

  const [eventPerms, reqBitPerms] = await Promise.all([
    getCirclePermissions(input.actorId, eventCircle.id),
    getCirclePermissions(input.actorId, reqBit.id),
  ]);
  if (eventCircle.parentId!==reqBit.id || (!eventPerms?.canManageCircle && !reqBitPerms?.canManageCircle)) {
    throw new Error("مجوز ثبت همکاری برای این ایونت یا بیت را ندارید.");
  }

  if (input.representativeId) {
    const [repUser] = await systemDb
      .select({ id: systemUsers.id })
      .from(systemUsers)
      .where(and(eq(systemUsers.id, input.representativeId), eq(systemUsers.isActive, true)));
    if (!repUser) throw new Error("نماینده انتخاب‌شده کاربر فعال نیست.");

    const [repMembership] = await systemDb
      .select({ id: circleMemberships.id })
      .from(circleMemberships)
      .where(
        and(
          inArray(circleMemberships.circleId, [reqBit.id, eventCircle.id]),
          eq(circleMemberships.userId, input.representativeId),
          isNull(circleMemberships.leftAt)
        )
      );
    if (
      !repMembership &&
      reqBit.ownerId !== input.representativeId &&
      eventCircle.ownerId !== input.representativeId
    ) {
      throw new Error("نماینده باید عضو فعال بیت درخواست‌کننده یا رویداد باشد.");
    }
  }

  const now = timestamp();
  const id = crypto.randomUUID();
  const modeLabel =
    input.mode === "outsourcing" ? "برون‌سپاری کامل" : "همکاری و منتورشیپ";

  await systemDb.transaction(async (tx) => {
    await tx.insert(collaborations).values({
      id,
      eventId: eventCircle.id,
      requestingBitId: reqBit.id,
      providingBitId: provBit.id,
      mode: input.mode,
      representativeId: input.representativeId ?? null,
      description,
      createdAt: now,
    });

    if (provBit.ownerId !== input.actorId) {
      await recordNotification(tx, {
        recipientId: provBit.ownerId,
        circleId: provBit.id,
        type: "collaboration_requested",
        title: `درخواست ${modeLabel} از ${reqBit.title}`,
        body: `در رویداد «${eventCircle.title}»: ${description}`,
      });
    }

    await tx.insert(systemAudit).values({
      id: crypto.randomUUID(),
      circleId: eventCircle.id,
      actorId: input.actorId,
      entityType: "collaboration",
      entityId: id,
      action: "collaboration.created",
      afterJson: JSON.stringify({
        requestingBitId: reqBit.id,
        providingBitId: provBit.id,
        mode: input.mode,
        representativeId: input.representativeId ?? null,
      }),
      createdAt: now,
    });
  });

  return id;
}

export async function listCollaborationsForUser(
  actorId: string,
  filters?: { circleId?: string }
) {
  const visible = await getVisibleCirclesForUser(actorId);
  const viewableIds = new Set(
    visible.filter((v) => v.permissions.canManageCircle).map((v) => v.circle.id)
  );

  const [rows, usersRows, allCircles] = await Promise.all([
    systemDb.select().from(collaborations).orderBy(desc(collaborations.createdAt)),
    systemDb
      .select({ id: systemUsers.id, fullName: systemUsers.fullName })
      .from(systemUsers),
    systemDb.select({ id: circles.id, title: circles.title,termId:circles.termId }).from(circles),
  ]);

  const userMap = new Map(usersRows.map((u) => [u.id, u.fullName]));
  const circleMap = new Map(allCircles.map((c) => [c.id, c.title]));

  return rows
    .filter((c) => {
      if (
        filters?.circleId &&
        c.eventId !== filters.circleId &&
        c.requestingBitId !== filters.circleId &&
        c.providingBitId !== filters.circleId
      ) {
        return false;
      }
      return (
        c.representativeId===actorId || viewableIds.has(c.eventId) ||
        viewableIds.has(c.requestingBitId) ||
        viewableIds.has(c.providingBitId)
      );
    })
    .map((c) => ({
      ...c,
      termId:allCircles.find(a=>a.id===c.eventId)?.termId,
 eventTitle: circleMap.get(c.eventId) ?? "",
      requestingBitTitle: circleMap.get(c.requestingBitId) ?? "",
      providingBitTitle: circleMap.get(c.providingBitId) ?? "",
      representativeName: c.representativeId
        ? userMap.get(c.representativeId) ?? null
        : null,
    }));
}
