import { and, eq, inArray, isNull } from "drizzle-orm";
import { systemDb } from "@/db/system-db";
import {
  circleMemberships,
  circleRoles,
  systemUsers,
} from "@/db/system-schema";
import {
  getCurrentSystemUser,
  handleRouteError,
  jsonErr,
  jsonOk,
} from "@/lib/system-auth";
import {
  getVisibleCirclesForUser,
  isSystemSecretary,
} from "@/lib/system-permissions";
import { listTasksForUser } from "@/lib/system-tasks";
import { listStandaloneTasksForUser } from "@/lib/standalone-tasks";

const BIT_COLORS: Record<string, string> = {
  bitmedia: "#EC4899",
  bitchallenge: "#254EDB",
  bitlearn: "#0D9488",
  bitroad: "#D97706",
  bitalk: "#7C3AED",
  zerobit: "#475569",
};

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const { id } = await context.params;
    const [entries, isSecretary] = await Promise.all([
      getVisibleCirclesForUser(user.id),
      isSystemSecretary(user.id),
    ]);

    const bitEntry = entries.find(
      (e) =>
        e.circle.kind === "bit" &&
        (e.circle.id === id || (e.circle.slug && e.circle.slug === id))
    );
    if (!bitEntry) return jsonErr("بیت مورد نظر یافت نشد.", 404);

    const bit = bitEntry.circle;
    const visibleChildEvents = entries.filter(
      (e) =>
        (e.circle.kind === "event" || e.circle.kind === "workgroup") &&
        e.circle.parentId === bit.id &&
        e.permissions.canView
    );

    const canAccessDetail =
      isSecretary ||
      bitEntry.permissions.canView ||
      visibleChildEvents.length > 0;

    if (!canAccessDetail) {
      return jsonErr("دسترسی به جزئیات این بیت محدود به اعضا و مسئولین آن است.", 403);
    }

    const canManageBit = bitEntry.permissions.canManageCircle;
    const visibleEventIds = visibleChildEvents.map((e) => e.circle.id);

    const [usersRows, bitMemberships, roleRows, eventTasksList, standaloneList] =
      await Promise.all([
        systemDb
          .select({ id: systemUsers.id, fullName: systemUsers.fullName })
          .from(systemUsers),
        canManageBit || bitEntry.isMember
          ? systemDb
              .select()
              .from(circleMemberships)
              .where(
                and(
                  eq(circleMemberships.circleId, bit.id),
                  isNull(circleMemberships.leftAt)
                )
              )
          : Promise.resolve([]),
        visibleEventIds.length > 0
          ? systemDb
              .select()
              .from(circleRoles)
              .where(inArray(circleRoles.circleId, visibleEventIds))
          : Promise.resolve([]),
        listTasksForUser(user.id),
        listStandaloneTasksForUser(user.id),
      ]);

    const userMap = new Map(usersRows.map((u) => [u.id, u.fullName]));
    const color = BIT_COLORS[(bit.slug || "").toLowerCase()] ?? "#254EDB";
    const childEventIdSet = new Set(visibleEventIds);

    const scopedEventTasks = eventTasksList.filter((t) =>
      childEventIdSet.has(t.eventId)
    );
    const scopedStandalone = standaloneList.filter((t) => t.bitId === bit.id);

    const members = bitMemberships.map((m) => ({
      id: m.id,
      userId: m.userId,
      fullName: userMap.get(m.userId) ?? "",
      avatarColor: color,
      role: (m.userId === bit.ownerId ? "coordinator" : "member") as "coordinator" | "member" | "mentor",
    }));
    if (
      (canManageBit || bitEntry.isMember) &&
      !members.some((m) => m.userId === bit.ownerId)
    ) {
      members.unshift({
        id: `owner-${bit.id}`,
        userId: bit.ownerId,
        fullName: userMap.get(bit.ownerId) ?? "",
        avatarColor: color,
        role: "coordinator",
      });
    }

    const visibleEventMap = new Map(visibleChildEvents.map((e) => [e.circle.id, e]));
    const scopedRoles = roleRows
      .filter((r) => {
        const ev = visibleEventMap.get(r.circleId);
        if (!ev) return false;
        return (
          ev.permissions.canManageCircle ||
          ev.mentoredRoleIds.includes(r.id) ||
          r.mentorId === user.id
        );
      })
      .map((r) => ({
        id: r.id,
        name: r.title,
        color,
        bitId: bit.id,
        circleId: r.circleId,
        eventTitle: visibleEventMap.get(r.circleId)?.circle.title ?? "",
        mentorName: r.mentorId ? userMap.get(r.mentorId) ?? null : null,
      }));

    return jsonOk({
      bit: {
        id: bit.id,
        name: bit.title,
        slug: bit.slug || bit.id,
        description: bit.description,
        color,
        ownerId: bit.ownerId,
        ownerName: userMap.get(bit.ownerId) ?? "",
        canManage: canManageBit,
        members,
      },
      roles: scopedRoles,
      events: visibleChildEvents.map((e) => ({
        id: e.circle.id,
        title: e.circle.title,
        status: e.circle.status,
        canManage: e.permissions.canManageCircle,
      })),
      tasks: scopedEventTasks,
      standaloneTasks: scopedStandalone,
    });
  } catch (err) {
    return handleRouteError(err, "خطا در دریافت اطلاعات بیت.");
  }
}
