import { and, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { systemDb } from "@/db/system-db";
import {
  circleMemberships,
  circles,
  systemUsers,
} from "@/db/system-schema";
import {
  getCurrentSystemUser,
  handleRouteError,
  jsonErr,
  jsonOk,
} from "@/lib/system-auth";
import {
  getAssociationRoot,
  getVisibleCirclesForUser,
  isSystemSecretary,
} from "@/lib/system-permissions";
import { createCircle } from "@/lib/system-structure";
import { listTasksForUser } from "@/lib/system-tasks";

const BIT_COLORS: Record<string, string> = {
  bitmedia: "#EC4899",
  bitchallenge: "#254EDB",
  bitlearn: "#0D9488",
  bitroad: "#D97706",
  bitalk: "#7C3AED",
  zerobit: "#475569",
};

const CreateBitSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1000).optional().default(""),
  slug: z.string().trim().max(80).optional(),
  ownerId: z.string().min(1).optional(),
});

export async function GET() {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const [entries, allUsers, visibleTasks] = await Promise.all([
      getVisibleCirclesForUser(user.id),
      systemDb
        .select({ id: systemUsers.id, fullName: systemUsers.fullName, isActive: systemUsers.isActive })
        .from(systemUsers),
      listTasksForUser(user.id),
    ]);

    const userMap = new Map(allUsers.map((u) => [u.id, u]));
    const isSecretary = await isSystemSecretary(user.id);
    const bitEntries = entries.filter((e) => e.circle.kind === "bit");
    const bitIds = bitEntries.map((b) => b.circle.id);

    const activeMemberships =
      bitIds.length > 0
        ? await systemDb
            .select()
            .from(circleMemberships)
            .where(
              and(
                inArray(circleMemberships.circleId, bitIds),
                isNull(circleMemberships.leftAt)
              )
            )
        : [];

    const eventEntriesByBit = new Map<string, typeof entries>();
    for (const e of entries) {
      if ((e.circle.kind === "event" || e.circle.kind === "workgroup") && e.circle.parentId) {
        const list = eventEntriesByBit.get(e.circle.parentId) ?? [];
        list.push(e);
        eventEntriesByBit.set(e.circle.parentId, list);
      }
    }

    const nowMs = Date.now();
    const bits = bitEntries.map((entry, idx) => {
      const bit = entry.circle;
      const childEvents = eventEntriesByBit.get(bit.id) ?? [];
      const hasVisibleChildEvent = childEvents.some((c) => c.permissions.canView);
      const canAccessDetail =
        isSecretary || entry.permissions.canView || hasVisibleChildEvent;

      const slugKey = (bit.slug || "").toLowerCase();
      const color = BIT_COLORS[slugKey] ?? "#254EDB";

      if (!canAccessDetail) {
        return {
          id: bit.id,
          name: bit.title,
          slug: bit.slug || bit.id,
          description: bit.description,
          color,
          status: bit.status,
          ownerId: bit.ownerId,
          ownerName: userMap.get(bit.ownerId)?.fullName ?? "",
          canAccessDetail: false,
          canManage: false,
          members: [],
          stats: null,
        };
      }

      const childIds = new Set(childEvents.map((c) => c.circle.id));
      const scopedTasks = visibleTasks.filter(
        (t) => childIds.has(t.eventId) && t.status !== "cancelled"
      );
      const total = scopedTasks.length;
      const completed = scopedTasks.filter((t) => t.status === "completed").length;
      const active = scopedTasks.filter(
        (t) => t.status === "in_progress" || t.status === "unassigned"
      ).length;
      const blocked = scopedTasks.filter((t) => t.status === "paused").length;
      const overdue = scopedTasks.filter(
        (t) =>
          t.dueAt &&
          t.status !== "completed" &&
          new Date(t.dueAt).getTime() < nowMs
      ).length;

      const rawMembers = activeMemberships.filter((m) => m.circleId === bit.id);
      const members = rawMembers.map((m) => ({
        id: m.id,
        userId: m.userId,
        fullName: userMap.get(m.userId)?.fullName ?? "",
        avatarColor: ["#254EDB", "#0D9488", "#D97706", "#4F46E5", "#64748B", "#EC4899"][idx % 6],
        role: (m.userId === bit.ownerId ? "coordinator" : "member") as "coordinator" | "member" | "mentor",
      }));
      if (!members.some((m) => m.userId === bit.ownerId)) {
        members.unshift({
          id: `owner-${bit.id}`,
          userId: bit.ownerId,
          fullName: userMap.get(bit.ownerId)?.fullName ?? "",
          avatarColor: color,
          role: "coordinator",
        });
      }

      return {
        id: bit.id,
        name: bit.title,
        slug: bit.slug || bit.id,
        description: bit.description,
        color,
        status: bit.status,
        ownerId: bit.ownerId,
        ownerName: userMap.get(bit.ownerId)?.fullName ?? "",
        canAccessDetail: true,
        canManage: entry.permissions.canManageCircle,
        members,
        stats: {
          total,
          completed,
          active,
          blocked,
          overdue,
          completionRate: total === 0 ? 0 : Math.round((completed / total) * 100),
        },
      };
    });

    return jsonOk({ bits });
  } catch (err) {
    return handleRouteError(err, "خطا در دریافت لیست بیت‌ها.");
  }
}

export async function POST(req: Request) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    if (!(await isSystemSecretary(user.id))) {
      return jsonErr("فقط دبیر انجمن می‌تواند بیت جدید بسازد.", 403);
    }
    const root = await getAssociationRoot();
    if (!root) return jsonErr("دایرهٔ اصلی انجمن یافت نشد.", 404);

    const body = await req.json().catch(() => null);
    const parsed = CreateBitSchema.safeParse(body);
    if (!parsed.success) return jsonErr("اطلاعات بیت معتبر نیست.", 400);

    const [existing] = await systemDb
      .select({ id: circles.id })
      .from(circles)
      .where(and(eq(circles.kind, "bit"), eq(circles.title, parsed.data.name)));
    if (existing) return jsonErr("بیتی با این نام از قبل وجود دارد.", 409);

    const id = await createCircle({
      actorId: user.id,
      parentId: root.id,
      kind: "bit",
      title: parsed.data.name,
      description: parsed.data.description,
      slug: parsed.data.slug,
      ownerId: parsed.data.ownerId ?? user.id,
    });
    return jsonOk({ id }, 201);
  } catch (err) {
    return handleRouteError(err, "خطا در ساخت بیت جدید.");
  }
}
