import {
  getCurrentSystemUser,
  handleRouteError,
  jsonErr,
  jsonOk,
} from "@/lib/system-auth";
import { getVisibleCirclesForUser } from "@/lib/system-permissions";

const BIT_COLORS: Record<string, string> = {
  bitmedia: "#EC4899",
  bitchallenge: "#254EDB",
  bitlearn: "#0D9488",
  bitroad: "#D97706",
  bitalk: "#7C3AED",
  zerobit: "#475569",
};

export async function GET() {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const entries = await getVisibleCirclesForUser(user.id);
    const circleMap = new Map(entries.map((e) => [e.circle.id, e.circle]));

    const tags = entries
      .filter(
        (e) =>
          (e.circle.kind === "event" || e.circle.kind === "workgroup") &&
          e.permissions.canView
      )
      .map((e) => {
        const parent = e.circle.parentId
          ? circleMap.get(e.circle.parentId)
          : undefined;
        const bitId = parent?.kind === "bit" ? parent.id : null;
        const color =
          BIT_COLORS[(parent?.slug ?? "").toLowerCase()] ?? "#254EDB";
        return {
          id: e.circle.id,
          name: e.circle.title,
          color,
          bitId,
          description: e.circle.description,
          canManage: e.permissions.canManageCircle,
        };
      });

    return jsonOk({ tags });
  } catch (err) {
    return handleRouteError(err, "خطا در دریافت فهرست رویدادهای مجاز.");
  }
}
