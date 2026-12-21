import { isNull } from "drizzle-orm";
import { systemDb } from "@/db/system-db";
import {
  circleMemberships,
  circleRoles,
  circles,
  systemUsers,
} from "@/db/system-schema";
import {
  getCurrentSystemUser,
  handleRouteError,
  jsonErr,
  jsonOk,
} from "@/lib/system-auth";

const BIT_COLORS: Record<string, string> = {
  bitmedia: "#EC4899",
  bitchallenge: "#254EDB",
  bitlearn: "#0D9488",
  bitroad: "#D97706",
  bitalk: "#7C3AED",
  zerobit: "#475569",
};

const AVATAR_PALETTE = [
  "#254EDB",
  "#0D9488",
  "#D97706",
  "#4F46E5",
  "#EC4899",
  "#7C3AED",
];

export async function GET() {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const [usersRows, allCircles, activeMemberships, rolesRows] = await Promise.all([
      systemDb.select().from(systemUsers),
      systemDb.select().from(circles),
      systemDb
        .select()
        .from(circleMemberships)
        .where(isNull(circleMemberships.leftAt)),
      systemDb.select().from(circleRoles),
    ]);

    const root = allCircles.find((c) => c.kind === "association");
    const circleMap = new Map(allCircles.map((c) => [c.id, c]));

    const colorForCircle = (circle: typeof allCircles[number]): string => {
      let cur: typeof circle | undefined = circle;
      while (cur) {
        if (cur.kind === "bit") {
          return BIT_COLORS[(cur.slug ?? "").toLowerCase()] ?? "#254EDB";
        }
        cur = cur.parentId ? circleMap.get(cur.parentId) : undefined;
      }
      return "#254EDB";
    };

    const members = usersRows
      .filter((u) => u.isActive)
      .map((u, idx) => {
        const isSecretary = Boolean(root && root.ownerId === u.id);
        const ownedBits = allCircles.filter(
          (c) => c.kind === "bit" && c.ownerId === u.id
        );
        const ownedEvents = allCircles.filter(
          (c) =>
            (c.kind === "event" || c.kind === "workgroup") && c.ownerId === u.id
        );
        const mentoredRoles = rolesRows.filter((r) => r.mentorId === u.id);
        const userCircleIds = new Set(
          activeMemberships.filter((m) => m.userId === u.id).map((m) => m.circleId)
        );

        const roleTags: Array<{
          id: string;
          label: string;
          kind: "secretary" | "head" | "coordinator" | "mentor" | "member" | "association";
          color: string;
        }> = [];

        if (isSecretary) {
          roleTags.push({
            id: `sec-${u.id}`,
            label: "دبیر انجمن",
            kind: "secretary",
            color: "#254EDB",
          });
        }

        for (const b of ownedBits) {
          roleTags.push({
            id: `head-${b.id}`,
            label: `هد ${b.title}`,
            kind: "head",
            color: colorForCircle(b),
          });
        }

        for (const ev of ownedEvents) {
          roleTags.push({
            id: `coord-${ev.id}`,
            label: `کوردینیتور ${ev.title}`,
            kind: "coordinator",
            color: colorForCircle(ev),
          });
        }

        for (const r of mentoredRoles) {
          const ev = circleMap.get(r.circleId);
          roleTags.push({
            id: `mentor-${r.id}`,
            label: ev ? `منتور ${r.title} (${ev.title})` : `منتور ${r.title}`,
            kind: "mentor",
            color: ev ? colorForCircle(ev) : "#4F46E5",
          });
        }

        const ownedSet = new Set([
          ...ownedBits.map((b) => b.id),
          ...ownedEvents.map((e) => e.id),
        ]);
        const mentoredCircleSet = new Set(mentoredRoles.map((r) => r.circleId));

        for (const cid of userCircleIds) {
          const c = circleMap.get(cid);
          if (!c || c.kind === "association" || ownedSet.has(cid)) continue;
          if (c.kind === "event" && mentoredCircleSet.has(cid)) continue;
          roleTags.push({
            id: `mem-${cid}-${u.id}`,
            label: `عضو ${c.title}`,
            kind: "member",
            color: colorForCircle(c),
          });
        }

        if (roleTags.length === 0) {
          roleTags.push({
            id: `assoc-${u.id}`,
            label: "عضو انجمن",
            kind: "association",
            color: "#64748B",
          });
        }

        const bitRoles = allCircles
          .filter(
            (c) =>
              c.kind === "bit" &&
              (c.ownerId === u.id || userCircleIds.has(c.id))
          )
          .map((b) => ({
            bitId: b.id,
            bitName: b.title,
            bitSlug: b.slug || b.id,
            bitColor: colorForCircle(b),
            role: (b.ownerId === u.id ? "coordinator" : "member") as
              | "coordinator"
              | "member"
              | "mentor",
          }));

        return {
          id: u.id,
          username: u.username,
          fullName: u.fullName,
          avatarColor: AVATAR_PALETTE[idx % AVATAR_PALETTE.length],
          associationRole: isSecretary
            ? ("secretary" as const)
            : u.isCoreMember || ownedBits.length > 0
              ? ("core_member" as const)
              : ("member" as const),
          isCoreMember: u.isCoreMember,
          joinedAt: u.createdAt,
          bitRoles,
          roleTags,
        };
      });

    return jsonOk({ members });
  } catch (err) {
    return handleRouteError(err, "خطا در دریافت فهرست اعضای انجمن.");
  }
}
