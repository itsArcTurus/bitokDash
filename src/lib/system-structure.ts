import { assertWritableCircle, closePending } from "./period";
import {systemTerms} from "@/db/system-schema";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { systemDb } from "@/db/system-db";
import {
  circleMemberships,
  circleRoles,
  circles,
  collaborations,
  eventTasks,
  roleMembers,
  systemAudit,
  systemUsers,
  taskAssignments, standaloneTasks,
  taskRequests, prerequisites, systemMeetings, systemMeetingAttendees,
  systemNotifications, systemInvites,
} from "@/db/system-schema";
import {
  assertCirclePlacement,
  assertOwnerReplacement,
  ownerTitle,
  type CircleKind,
} from "./system-rules";
import {
  collectDescendantCircleIds,
  getCircleChain,
  getCirclePermissions,
  getVisibleCirclesForUser,
} from "./system-permissions";
import { recordNotification } from "./system-notifications";

const timestamp = () => new Date().toISOString();

async function assertActiveUser(userId: string) {
  const [user] = await systemDb
    .select({ id: systemUsers.id, fullName: systemUsers.fullName })
    .from(systemUsers)
    .where(and(eq(systemUsers.id, userId), eq(systemUsers.isActive, true)));
  if (!user) throw new Error("کاربر فعال یافت نشد.");
  return user;
}

async function requireCircleOwner(actorId: string, circleId: string, allowCompleted = false) {
  await assertWritableCircle(circleId,allowCompleted);
  const permissions = await getCirclePermissions(actorId, circleId);
  if (!permissions?.canManageCircle) {
    throw new Error("مجوز مدیریت این Circle را ندارید.");
  }
}

async function assertCircleMember(userId: string, circleId: string) {
  const [member] = await systemDb
    .select({ id: circleMemberships.id })
    .from(circleMemberships)
    .where(
      and(
        eq(circleMemberships.userId, userId),
        eq(circleMemberships.circleId, circleId),
        isNull(circleMemberships.leftAt)
      )
    );
  if (!member) throw new Error("فرد عضو فعال این Circle نیست.");
}

export async function createCircle(input: {
  actorId: string;
  parentId: string;
  kind: Exclude<CircleKind, "association">;
  title: string;
  description?: string;
  slug?: string;
  ownerId: string;
}) {
  if (!input.title.trim()) throw new Error("عنوان Circle الزامی است.");
  await requireCircleOwner(input.actorId, input.parentId);
  await assertActiveUser(input.ownerId);
  const [parent] = await systemDb
    .select()
    .from(circles)
    .where(eq(circles.id, input.parentId));
  if (!parent) throw new Error("Circle بالادستی یافت نشد.");
  const depth = assertCirclePlacement(parent, input.kind);
  const now = timestamp();
  const id = crypto.randomUUID();
  await systemDb.transaction(async (tx) => {
    const [term]=await tx.select().from(systemTerms).where(eq(systemTerms.isActive,true));
    if (input.kind==="event" && !term && (await tx.select().from(systemTerms).limit(1)).length) throw Error("دوره فعالی وجود ندارد.");
    await tx.insert(circles).values({
      termId:input.kind==="event"?term?.id:parent.termId,
      id,
      parentId: parent.id,
      kind: input.kind,
      title: input.title.trim(),
      description: input.description?.trim() ?? "",
      slug: input.slug?.trim() || null,
      depth,
      ownerId: input.ownerId,
      createdAt: now,
    });
    await tx.insert(circleMemberships).values({
      id: crypto.randomUUID(),
      circleId: id,
      userId: input.ownerId,
      joinedAt: now,
    });
    await tx.insert(systemAudit).values({
      id: crypto.randomUUID(),
      circleId: id,
      actorId: input.actorId,
      entityType: "circle",
      entityId: id,
      action: "circle.created",
      afterJson: JSON.stringify({
        kind: input.kind,
        title: input.title.trim(),
        ownerId: input.ownerId,
      }),
      createdAt: now,
    });
    if (input.ownerId !== input.actorId) {
      await recordNotification(tx, {
        recipientId: input.ownerId,
        circleId: id,
        type: "circle_created",
        title: `مسئولیت دایرهٔ جدید: ${input.title.trim()}`,
        body: `شما به‌عنوان Owner دایرهٔ «${input.title.trim()}» تعیین شدید.`,
      });
    }
  });
  return id;
}

export async function updateCircle(input: {
  actorId: string;
  circleId: string;
  title?: string;
  description?: string;
  slug?: string | null;
}) {
  const [circle] = await systemDb
    .select()
    .from(circles)
    .where(eq(circles.id, input.circleId));
  if (!circle) throw new Error("Circle یافت نشد.");

  await requireCircleOwner(input.actorId, circle.id);
  if (circle.status === "archived") {
    throw new Error("دایرهٔ آرشیوشده قابل ویرایش نیست.");
  }

  const nextTitle = input.title !== undefined ? input.title.trim() : circle.title;
  if (!nextTitle) throw new Error("عنوان Circle الزامی است.");
  const nextDescription =
    input.description !== undefined ? input.description.trim() : circle.description;
  const nextSlug =
    input.slug !== undefined ? input.slug?.trim() || null : circle.slug;

  const now = timestamp();
  await systemDb.transaction(async (tx) => {
    await tx
      .update(circles)
      .set({ title: nextTitle, description: nextDescription, slug: nextSlug })
      .where(eq(circles.id, circle.id));
    await tx.insert(systemAudit).values({
      id: crypto.randomUUID(),
      circleId: circle.id,
      actorId: input.actorId,
      entityType: "circle",
      entityId: circle.id,
      action: "circle.updated",
      beforeJson: JSON.stringify({
        title: circle.title,
        description: circle.description,
        slug: circle.slug,
      }),
      afterJson: JSON.stringify({
        title: nextTitle,
        description: nextDescription,
        slug: nextSlug,
      }),
      createdAt: now,
    });
  });
}

export async function replaceCircleOwner(input: {
  actorId: string;
  circleId: string;
  nextOwnerId: string;
}) {
  const [circle] = await systemDb
    .select()
    .from(circles)
    .where(eq(circles.id, input.circleId));
  if (!circle) throw new Error("Circle یافت نشد.");
  await assertWritableCircle(circle.id);
  await requireCircleOwner(input.actorId, circle.parentId ?? circle.id);
  await assertActiveUser(input.nextOwnerId);
  assertOwnerReplacement(circle.ownerId, input.nextOwnerId);
  const now = timestamp();
  await systemDb.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: circleMemberships.id })
      .from(circleMemberships)
      .where(
        and(
          eq(circleMemberships.circleId, circle.id),
          eq(circleMemberships.userId, input.nextOwnerId),
          isNull(circleMemberships.leftAt)
        )
      );
    if (!existing) {
      await tx.insert(circleMemberships).values({
        id: crypto.randomUUID(),
        circleId: circle.id,
        userId: input.nextOwnerId,
        joinedAt: now,
      });
    }
    const updated = await tx
      .update(circles)
      .set({ ownerId: input.nextOwnerId })
      .where(and(eq(circles.id, circle.id), eq(circles.ownerId, circle.ownerId)))
      .returning({ id: circles.id });
    if (updated.length !== 1) {
      throw new Error("Owner هم‌زمان تغییر کرده است؛ دوباره تلاش کنید.");
    }
    await tx.insert(systemAudit).values({
      id: crypto.randomUUID(),
      circleId: circle.id,
      actorId: input.actorId,
      entityType: "circle",
      entityId: circle.id,
      action: "circle.owner_replaced",
      beforeJson: JSON.stringify({ ownerId: circle.ownerId }),
      afterJson: JSON.stringify({ ownerId: input.nextOwnerId }),
      createdAt: now,
    });
    if (input.nextOwnerId !== input.actorId) {
      await recordNotification(tx, {
        recipientId: input.nextOwnerId,
        circleId: circle.id,
        type: "owner_assigned",
        title: `تعیین به‌عنوان Owner در ${circle.title}`,
        body: `مسئولیت دایرهٔ «${circle.title}» به شما واگذار شد.`,
      });
    }
  });
}

export async function completeEvent(input: { actorId: string; circleId: string }) {
  const [circle] = await systemDb
    .select()
    .from(circles)
    .where(eq(circles.id, input.circleId));
  if (!circle) throw new Error("Circle یافت نشد.");
  if (circle.kind !== "event" && circle.kind !== "workgroup") {
    throw new Error("فقط ایونت‌ها و زیرحلقه‌های کاری قابلیت تکمیل دارند.");
  }
  await requireCircleOwner(input.actorId, circle.id, true);
  if (circle.status === "archived") {
    throw new Error("ایونت آرشیوشده قابل بازگشت به حالت تکمیل‌شده نیست.");
  }
  if (circle.status === "completed") return;

  const now = timestamp();
  await systemDb.transaction(async (tx) => {
    const ids = await tx.select({id:eventTasks.id}).from(eventTasks).where(eq(eventTasks.eventId,circle.id));
    await closePending(tx,ids.map(t=>t.id),now);
    await tx
      .update(circles)
      .set({ status: "completed", completedAt: now })
      .where(eq(circles.id, circle.id));
    await tx.insert(systemAudit).values({
      id: crypto.randomUUID(),
      circleId: circle.id,
      actorId: input.actorId,
      entityType: "circle",
      entityId: circle.id,
      action: "event.completed",
      beforeJson: JSON.stringify({ status: circle.status }),
      afterJson: JSON.stringify({ status: "completed", completedAt: now }),
      createdAt: now,
    });
  });
}

export async function archiveEvent(input: { actorId: string; circleId: string }) {
  const [circle] = await systemDb
    .select()
    .from(circles)
    .where(eq(circles.id, input.circleId));
  if (!circle) throw new Error("Circle یافت نشد.");
  if (circle.kind !== "event" && circle.kind !== "workgroup") {
    throw new Error("دایره‌های ثابت انجمن قابل آرشیو نیستند.");
  }
  await requireCircleOwner(input.actorId, circle.id, true);
  if (circle.status === "archived") return;

  const now = timestamp();
  await systemDb.transaction(async (tx) => {
    const ids = await tx.select({id:eventTasks.id}).from(eventTasks).where(eq(eventTasks.eventId,circle.id));
    await closePending(tx,ids.map(t=>t.id),now);
    await tx
      .update(circles)
      .set({
        status: "archived",
        completedAt: circle.completedAt ?? now,
        archivedAt: now,
      })
      .where(eq(circles.id, circle.id));
    await tx.insert(systemAudit).values({
      id: crypto.randomUUID(),
      circleId: circle.id,
      actorId: input.actorId,
      entityType: "circle",
      entityId: circle.id,
      action: "event.archived",
      beforeJson: JSON.stringify({ status: circle.status }),
      afterJson: JSON.stringify({ status: "archived", archivedAt: now }),
      createdAt: now,
    });
  });
}

export async function restoreEvent(input: { actorId: string; circleId: string }) {
  const [circle] = await systemDb.select().from(circles).where(eq(circles.id, input.circleId));
  if (!circle || (circle.kind !== "event" && circle.kind !== "workgroup")) throw new Error("ایونت یافت نشد.");
  const permissions = await getCirclePermissions(input.actorId, circle.id);
  if (!permissions?.canManageCircle) throw new Error("مجوز مدیریت ایونت را ندارید.");
  if (circle.status !== "archived") throw new Error("ایونت آرشیوشده نیست.");
  const now = timestamp();
  await systemDb.transaction(async (tx) => {
    await tx.update(circles).set({ status: "active", completedAt: null, archivedAt: null }).where(eq(circles.id, circle.id));
    await tx.insert(systemAudit).values({ id: crypto.randomUUID(), circleId: circle.id, actorId: input.actorId,
      entityType: "circle", entityId: circle.id, action: "event.restored", createdAt: now });
  });
}

export async function deleteEventPermanently(input: { actorId: string; circleId: string }) {
  const [circle] = await systemDb.select().from(circles).where(eq(circles.id, input.circleId));
  if (!circle || circle.kind !== "event") throw new Error("ایونت یافت نشد.");
  const permissions = await getCirclePermissions(input.actorId, circle.id);
  if (!permissions?.canManageCircle) throw new Error("مجوز حذف ایونت را ندارید.");
  const children = await systemDb.select({ id: circles.id }).from(circles).where(eq(circles.parentId, circle.id));
  const circleIds = [circle.id, ...children.map((child) => child.id)];
  await systemDb.transaction(async (tx) => {
    const tasks = await tx.select({ id: eventTasks.id }).from(eventTasks).where(inArray(eventTasks.eventId, circleIds));
    const taskIds = tasks.map((task) => task.id);
    const roles = await tx.select({ id: circleRoles.id }).from(circleRoles).where(inArray(circleRoles.circleId, circleIds));
    const roleIds = roles.map((role) => role.id);
    const meetings = await tx.select({ id: systemMeetings.id }).from(systemMeetings).where(inArray(systemMeetings.circleId, circleIds));
    if (meetings.length) await tx.delete(systemMeetingAttendees).where(inArray(systemMeetingAttendees.meetingId, meetings.map((meeting) => meeting.id)));
    await tx.delete(systemMeetings).where(inArray(systemMeetings.circleId, circleIds));
    if (taskIds.length) {
      await tx.delete(prerequisites).where(inArray(prerequisites.taskId, taskIds));
      await tx.delete(prerequisites).where(inArray(prerequisites.requiresId, taskIds));
      await tx.delete(taskRequests).where(inArray(taskRequests.taskId, taskIds));
      await tx.delete(taskAssignments).where(inArray(taskAssignments.taskId, taskIds));
      await tx.update(eventTasks).set({ parentTaskId: null }).where(inArray(eventTasks.id, taskIds));
      await tx.delete(eventTasks).where(inArray(eventTasks.id, taskIds));
    }
    if (roleIds.length) await tx.delete(roleMembers).where(inArray(roleMembers.roleId, roleIds));
    await tx.delete(circleRoles).where(inArray(circleRoles.circleId, circleIds));
    await tx.delete(collaborations).where(inArray(collaborations.eventId, circleIds));
    await tx.delete(systemNotifications).where(inArray(systemNotifications.circleId, circleIds));
    await tx.delete(systemAudit).where(inArray(systemAudit.circleId, circleIds));
    await tx.delete(circleMemberships).where(inArray(circleMemberships.circleId, circleIds));
    await tx.delete(systemInvites).where(inArray(systemInvites.associationId, circleIds));
    for (const child of children) await tx.delete(circles).where(eq(circles.id, child.id));
    await tx.delete(circles).where(eq(circles.id, circle.id));
  });
}

export async function addCircleMember(input: {
  actorId: string;
  circleId: string;
  userId: string;
}) {
  await requireCircleOwner(input.actorId, input.circleId);
  await assertActiveUser(input.userId);
  const [circle] = await systemDb
    .select({ id: circles.id, title: circles.title, status: circles.status })
    .from(circles)
    .where(eq(circles.id, input.circleId));
  if (!circle) throw new Error("Circle یافت نشد.");
  if (circle.status !== "active") {
    throw new Error("به دایرهٔ غیرفعال نمی‌توان عضو اضافه کرد.");
  }

  const now = timestamp();
  await systemDb.transaction(async (tx) => {
    await tx.insert(circleMemberships).values({
      id: crypto.randomUUID(),
      circleId: input.circleId,
      userId: input.userId,
      joinedAt: now,
    });
    await tx.insert(systemAudit).values({
      id: crypto.randomUUID(),
      circleId: input.circleId,
      actorId: input.actorId,
      entityType: "membership",
      entityId: input.userId,
      action: "member.joined",
      afterJson: JSON.stringify({ userId: input.userId }),
      createdAt: now,
    });
    if (input.userId !== input.actorId) {
      await recordNotification(tx, {
        recipientId: input.userId,
        circleId: input.circleId,
        type: "member_joined",
        title: `عضویت در ${circle.title}`,
        body: `شما به دایرهٔ «${circle.title}» اضافه شدید.`,
      });
    }
  });
}

/**
 * Per §7.8 & §12: Removing a member preserves historical memberships,
 * unassigns active tasks (`unassigned`) in the circle subtree, closes active
 * assignments, notifies affected Owners immediately, and refuses Owner exit
 * without a valid successor.
 */
export async function removeCircleMember(input: {
  actorId: string;
  circleId: string;
  userId: string;
  replacementOwnerId?: string;
}) {
  const [circle] = await systemDb
    .select()
    .from(circles)
    .where(eq(circles.id, input.circleId));
  if (!circle) throw new Error("Circle یافت نشد.");

  await assertWritableCircle(circle.id);
  const perms = await getCirclePermissions(input.actorId, circle.id);
  if (!perms?.canManageMembers && input.actorId !== input.userId) {
    throw new Error("مجوز حذف یا ثبت خروج این عضو را ندارید.");
  }

  if (circle.ownerId === input.userId) {
    if (!input.replacementOwnerId) {
      throw new Error("پیش از خروج Owner باید جانشین متفاوت و معتبر تعیین شود.");
    }
    await replaceCircleOwner({
      actorId: input.actorId,
      circleId: circle.id,
      nextOwnerId: input.replacementOwnerId,
    });
  }

  const allCircles = await systemDb.select().from(circles);
  const subtreeCircleIds = [
    circle.id,
    ...collectDescendantCircleIds(circle.id, allCircles),
  ];

  // Ensure user is not still an active Owner of any active descendant circle
  const ownedActiveDescendants = allCircles.filter(
    (c) =>
      c.id !== circle.id &&
      subtreeCircleIds.includes(c.id) &&
      c.status === "active" &&
      c.ownerId === input.userId
  );
  if (ownedActiveDescendants.length > 0) {
    throw new Error(
      `پیش از خروج عضو باید Owner دایرهٔ زیرمجموعه (${ownedActiveDescendants[0].title}) جایگزین شود.`
    );
  }

  const now = timestamp();
  const [leavingUser] = await systemDb
    .select({ fullName: systemUsers.fullName })
    .from(systemUsers)
    .where(eq(systemUsers.id, input.userId));
  const leavingName = leavingUser?.fullName ?? input.userId;

  const result = await systemDb.transaction(async (tx) => {
    if (circle.kind === "association") {
      // Preserve audit history and existing references when membership ends.
      await tx.update(systemUsers).set({isActive:false}).where(eq(systemUsers.id,input.userId));
    }
    if (circle.kind === "association" || circle.kind === "bit") {
      await tx.update(standaloneTasks).set({assigneeId:null,status:"unassigned",updatedAt:now})
        .where(and(eq(standaloneTasks.assigneeId,input.userId),isNull(standaloneTasks.deletedAt),
          inArray(standaloneTasks.status,["in_progress","paused"]),
          circle.kind==="bit" ? eq(standaloneTasks.bitId,circle.id) : undefined));
    }
    await tx
      .update(circleMemberships)
      .set({ leftAt: now })
      .where(
        and(
          inArray(circleMemberships.circleId, subtreeCircleIds),
          eq(circleMemberships.userId, input.userId),
          isNull(circleMemberships.leftAt)
        )
      );

    const subtreeRoles = await tx
      .select({ id: circleRoles.id, mentorId: circleRoles.mentorId })
      .from(circleRoles)
      .where(inArray(circleRoles.circleId, subtreeCircleIds));

    if (subtreeRoles.length > 0) {
      await tx
        .update(roleMembers)
        .set({ leftAt: now })
        .where(
          and(
            inArray(
              roleMembers.roleId,
              subtreeRoles.map((r) => r.id)
            ),
            eq(roleMembers.userId, input.userId),
            isNull(roleMembers.leftAt)
          )
        );
      await tx
        .update(circleRoles)
        .set({ mentorId: null })
        .where(
          and(
            inArray(circleRoles.circleId, subtreeCircleIds),
            eq(circleRoles.mentorId, input.userId)
          )
        );
    }

    const activeTasks = await tx
      .select()
      .from(eventTasks)
      .where(
        and(
          inArray(eventTasks.eventId, subtreeCircleIds),
          eq(eventTasks.assigneeId, input.userId),
          inArray(eventTasks.status, ["in_progress", "paused"])
        )
      );

    const roleMentorMap = new Map(
      subtreeRoles.map((r) => [r.id, r.mentorId])
    );
    const circleOwnerMap = new Map(
      allCircles.map((c) => [c.id, c.ownerId])
    );

    const notifyTargets = new Map<string, { circleId: string; titles: string[] }>();

    await closePending(tx,activeTasks.map(t=>t.id),now);
    for (const task of activeTasks) {
      await tx
        .update(eventTasks)
        .set({
          assigneeId: null,
          status: "unassigned",
          updatedAt: now,
        })
        .where(eq(eventTasks.id, task.id));

      await tx
        .update(taskAssignments)
        .set({ endedAt: now })
        .where(
          and(
            eq(taskAssignments.taskId, task.id),
            eq(taskAssignments.assigneeId, input.userId),
            isNull(taskAssignments.endedAt)
          )
        );

      const ownerTarget =
        (task.roleId ? roleMentorMap.get(task.roleId) : null) ||
        circleOwnerMap.get(task.eventId) ||
        circle.ownerId;

      if (ownerTarget && ownerTarget !== input.userId) {
        const entry = notifyTargets.get(ownerTarget) ?? {
          circleId: task.eventId,
          titles: [],
        };
        entry.titles.push(task.title);
        notifyTargets.set(ownerTarget, entry);
      }
    }

    for (const [recipientId, info] of notifyTargets.entries()) {
      await recordNotification(tx, {
        recipientId,
        circleId: info.circleId,
        type: "task_unassigned_member_exit",
        title: `فوری: بی‌مسئول شدن ${info.titles.length} تسک با خروج ${leavingName}`,
        body: `تسک‌های بدون مسئول‌شده: ${info.titles.join("، ")}`,
      });
    }

    if (circle.ownerId !== input.userId && !notifyTargets.has(circle.ownerId)) {
      await recordNotification(tx, {
        recipientId: circle.ownerId,
        circleId: circle.id,
        type: "member_left",
        title: `خروج عضو از ${circle.title}`,
        body: `${leavingName} از دایرهٔ «${circle.title}» خارج شد.`,
      });
    }

    await tx.insert(systemAudit).values({
      id: crypto.randomUUID(),
      circleId: circle.id,
      actorId: input.actorId,
      entityType: "membership",
      entityId: input.userId,
      action: "member.left",
      afterJson: JSON.stringify({
        userId: input.userId,
        unassignedTaskCount: activeTasks.length,
      }),
      createdAt: now,
    });

    return { unassignedTaskCount: activeTasks.length };
  });

  return result;
}

export async function createCircleRole(input: {
  actorId: string;
  circleId: string;
  title: string;
  description?: string;
  mentorId?: string;
}) {
  if (!input.title.trim()) throw new Error("عنوان نقش الزامی است.");
  await assertWritableCircle(input.circleId);
  const perms = await getCirclePermissions(input.actorId, input.circleId);
  const [circle] = await systemDb.select().from(circles).where(eq(circles.id, input.circleId));
  if (!perms?.canManageCircle) {
    const [existing] = await systemDb.select({ id: circleRoles.id }).from(circleRoles)
      .where(and(eq(circleRoles.circleId, input.circleId), eq(circleRoles.mentorId, input.actorId))).limit(1);
    if (circle?.kind !== "event" || !existing || !perms?.canManageRole(existing.id) || input.mentorId !== input.actorId) {
      throw new Error("مجوز ساخت تیم با این منتور در رویداد را ندارید.");
    }
  }
  if (input.mentorId === circle?.ownerId) {
    throw new Error("Owner در Circle خودش نقش کاری دیگری نمی‌گیرد.");
  }
  if (input.mentorId) await assertCircleMember(input.mentorId, input.circleId);
  const now = timestamp();
  const id = crypto.randomUUID();
  await systemDb.transaction(async (tx) => {
    await tx.insert(circleRoles).values({
      id,
      circleId: input.circleId,
      title: input.title.trim(),
      description: input.description?.trim() ?? "",
      mentorId: input.mentorId ?? null,
      createdAt: now,
    });
    await tx.insert(systemAudit).values({
      id: crypto.randomUUID(),
      circleId: input.circleId,
      actorId: input.actorId,
      entityType: "role",
      entityId: id,
      action: "role.created",
      afterJson: JSON.stringify({
        title: input.title.trim(),
        mentorId: input.mentorId ?? null,
      }),
      createdAt: now,
    });
  });
  return id;
}

export async function updateCircleRole(input: {
  actorId: string;
  roleId: string;
  title?: string;
  description?: string;
  mentorId?: string | null;
}) {
  const [role] = await systemDb
    .select()
    .from(circleRoles)
    .where(eq(circleRoles.id, input.roleId));
  if (!role) throw new Error("نقش یافت نشد.");
  await requireCircleOwner(input.actorId, role.circleId);

  const [circle] = await systemDb
    .select({ ownerId: circles.ownerId })
    .from(circles)
    .where(eq(circles.id, role.circleId));

  const nextMentorId =
    input.mentorId !== undefined ? input.mentorId : role.mentorId;
  if (nextMentorId && nextMentorId === circle?.ownerId) {
    throw new Error("Owner در Circle خودش نقش کاری دیگری نمی‌گیرد.");
  }
  if (nextMentorId) await assertCircleMember(nextMentorId, role.circleId);

  const nextTitle = input.title !== undefined ? input.title.trim() : role.title;
  if (!nextTitle) throw new Error("عنوان نقش الزامی است.");
  const nextDescription =
    input.description !== undefined ? input.description.trim() : role.description;

  const now = timestamp();
  await systemDb.transaction(async (tx) => {
    await tx
      .update(circleRoles)
      .set({ title: nextTitle, description: nextDescription, mentorId: nextMentorId ?? null })
      .where(eq(circleRoles.id, role.id));
    await tx.insert(systemAudit).values({
      id: crypto.randomUUID(),
      circleId: role.circleId,
      actorId: input.actorId,
      entityType: "role",
      entityId: role.id,
      action: "role.updated",
      beforeJson: JSON.stringify({ title: role.title, mentorId: role.mentorId }),
      afterJson: JSON.stringify({ title: nextTitle, mentorId: nextMentorId ?? null }),
      createdAt: now,
    });
  });
}

export async function addRoleMember(input: {
  actorId: string;
  roleId: string;
  userId: string;
}) {
  const [role] = await systemDb
    .select()
    .from(circleRoles)
    .where(eq(circleRoles.id, input.roleId));
  if (!role) throw new Error("نقش یافت نشد.");
  await assertWritableCircle(role.circleId);
  const permissions = await getCirclePermissions(input.actorId, role.circleId);
  if (!permissions?.canManageRole(role.id)) {
    throw new Error("مجوز مدیریت این نقش را ندارید.");
  }
  const [circle] = await systemDb
    .select({ ownerId: circles.ownerId })
    .from(circles)
    .where(eq(circles.id, role.circleId));
  if (input.userId === circle?.ownerId) {
    throw new Error("Owner در Circle خودش نقش کاری دیگری نمی‌گیرد.");
  }
  await assertCircleMember(input.userId, role.circleId);
  const now = timestamp();
  await systemDb.transaction(async (tx) => {
    await tx.insert(roleMembers).values({
      id: crypto.randomUUID(),
      roleId: role.id,
      userId: input.userId,
      joinedAt: now,
    });
    await tx.insert(systemAudit).values({
      id: crypto.randomUUID(),
      circleId: role.circleId,
      actorId: input.actorId,
      entityType: "role_membership",
      entityId: role.id,
      action: "role.member_added",
      afterJson: JSON.stringify({ userId: input.userId }),
      createdAt: now,
    });
  });
}

export async function removeRoleMember(input: {
  actorId: string;
  roleId: string;
  userId: string;
}) {
  const [role] = await systemDb
    .select()
    .from(circleRoles)
    .where(eq(circleRoles.id, input.roleId));
  if (!role) throw new Error("نقش یافت نشد.");
  await assertWritableCircle(role.circleId);
  const permissions = await getCirclePermissions(input.actorId, role.circleId);
  if (!permissions?.canManageRole(role.id) && input.actorId !== input.userId) {
    throw new Error("مجوز مدیریت این نقش را ندارید.");
  }

  const now = timestamp();
  await systemDb.transaction(async (tx) => {
    await tx
      .update(roleMembers)
      .set({ leftAt: now })
      .where(
        and(
          eq(roleMembers.roleId, role.id),
          eq(roleMembers.userId, input.userId),
          isNull(roleMembers.leftAt)
        )
      );
    await tx.insert(systemAudit).values({
      id: crypto.randomUUID(),
      circleId: role.circleId,
      actorId: input.actorId,
      entityType: "role_membership",
      entityId: role.id,
      action: "role.member_removed",
      afterJson: JSON.stringify({ userId: input.userId }),
      createdAt: now,
    });
  });
}

export async function getCircleTreeForUser(actorId: string) {
  const entries = await getVisibleCirclesForUser(actorId);
  const usersRows = await systemDb
    .select({ id: systemUsers.id, fullName: systemUsers.fullName, username: systemUsers.username })
    .from(systemUsers);
  const userMap = new Map(usersRows.map((u) => [u.id, u]));

  return entries
    .filter((entry) => entry.permissions.canView || entry.circle.kind === "association" || entry.circle.kind === "bit")
    .map((entry) => {
      const owner = userMap.get(entry.circle.ownerId);
      return {
        ...entry.circle,
        ownerTitle: entry.ownerTitle,
        ownerName: owner?.fullName ?? "",
        isDirectOwner: entry.isDirectOwner,
        isMember: entry.isMember,
        permissions: entry.permissions,
      };
    });
}

export async function getCircleDetailForUser(actorId: string, circleId: string) {
  const perms = await getCirclePermissions(actorId, circleId);
  if (!perms) throw new Error("Circle یافت نشد.");

  const chain = await getCircleChain(circleId);
  if (!chain) throw new Error("Circle یافت نشد.");

  // Static bits and root association overview remain discoverable per §1.1 & §2.1,
  // while management/audit/member details strictly follow §6.1 & §6.2.
  const canInspectFullDetails = perms.canManageCircle;
  if (!perms.canView && chain.circle.kind !== "bit" && chain.circle.kind !== "association") {
    throw new Error("دسترسی به جزئیات این Circle ندارید.");
  }

  const [usersRows, childRows, memberRows, roleRows, taskRows, collabRows] =
    await Promise.all([
      systemDb
        .select({
          id: systemUsers.id,
          username: systemUsers.username,
          fullName: systemUsers.fullName,
          isActive: systemUsers.isActive,
        })
        .from(systemUsers),
      systemDb
        .select()
        .from(circles)
        .where(eq(circles.parentId, circleId)),
      canInspectFullDetails
        ? systemDb
            .select()
            .from(circleMemberships)
            .where(eq(circleMemberships.circleId, circleId))
            .orderBy(desc(circleMemberships.joinedAt))
        : Promise.resolve([]),
      canInspectFullDetails
        ? systemDb
            .select()
            .from(circleRoles)
            .where(eq(circleRoles.circleId, circleId))
        : Promise.resolve([]),
      canInspectFullDetails
        ? systemDb
            .select()
            .from(eventTasks)
            .where(and(eq(eventTasks.eventId, circleId),isNull(eventTasks.deletedAt)))
        : Promise.resolve([]),
      canInspectFullDetails
        ? systemDb
            .select()
            .from(collaborations)
            .where(eq(collaborations.eventId, circleId))
        : Promise.resolve([]),
    ]);

  const userMap = new Map(usersRows.map((u) => [u.id, u]));
  const roleIds = roleRows.map((r) => r.id);
  const roleMemberRows =
    roleIds.length > 0
      ? await systemDb
          .select()
          .from(roleMembers)
          .where(inArray(roleMembers.roleId, roleIds))
      : [];

  return {
    circle: {
      ...chain.circle,
      ownerTitle: ownerTitle(chain.circle),
      ownerName: userMap.get(chain.circle.ownerId)?.fullName ?? "",
    },
    ancestors: chain.ancestors.map((a) => ({
      id: a.id,
      kind: a.kind,
      title: a.title,
      ownerTitle: ownerTitle(a),
    })),
    children: (canInspectFullDetails?childRows:[]).map((c) => ({
      ...c,
      ownerTitle: ownerTitle(c),
      ownerName: userMap.get(c.ownerId)?.fullName ?? "",
    })),
    members: memberRows.map((m) => ({
      ...m,
      fullName: userMap.get(m.userId)?.fullName ?? "",
      username: userMap.get(m.userId)?.username ?? "",
      isActiveUser: userMap.get(m.userId)?.isActive ?? false,
    })),
    roles: roleRows.map((r) => ({
      ...r,
      mentorName: r.mentorId ? userMap.get(r.mentorId)?.fullName ?? null : null,
      members: roleMemberRows
        .filter((rm) => rm.roleId === r.id && !rm.leftAt)
        .map((rm) => ({
          userId: rm.userId,
          fullName: userMap.get(rm.userId)?.fullName ?? "",
        })),
    })),
    tasks: taskRows.filter(t=>!t.deletedAt).map((t) => ({
      ...t,
      assigneeName: t.assigneeId ? userMap.get(t.assigneeId)?.fullName ?? null : null,
    })),
    collaborations: collabRows,
    permissions: {
      canView: perms.canView,
      canManageCircle: perms.canManageCircle,
      canManageMembers: perms.canManageMembers,
      canCreateChild: perms.canCreateChild,
      canSendCircleNotification: perms.canSendCircleNotification,
    },
  };
}
