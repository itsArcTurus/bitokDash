import {
  getCurrentSystemUser,
  handleRouteError,
  jsonErr,
  jsonOk,
} from "@/lib/system-auth";
import { getCircleAuditLogs } from "@/lib/system-notifications";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const { id } = await context.params;
    const { searchParams } = new URL(req.url);
    const includeDescendants = searchParams.get("includeDescendants") === "1";
    const limitParam = Number(searchParams.get("limit") ?? "100");
    const logs = await getCircleAuditLogs({
      actorId: user.id,
      circleId: id,
      includeDescendants,
      limit: Number.isFinite(limitParam) ? limitParam : 100,
    });
    return jsonOk({ logs });
  } catch (err) {
    return handleRouteError(err, "خطا در دریافت تاریخچهٔ تغییرات.");
  }
}
