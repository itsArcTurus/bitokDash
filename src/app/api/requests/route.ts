import {
  getCurrentSystemUser,
  handleRouteError,
  jsonErr,
  jsonOk,
} from "@/lib/system-auth";
import { listRequestsForUser } from "@/lib/system-tasks";

export async function GET(req: Request) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const { searchParams } = new URL(req.url);
    const rawRole = searchParams.get("role");
    const role =
      rawRole === "reviewer" || rawRole === "requester" || rawRole === "all"
        ? rawRole
        : undefined;
    const status = searchParams.get("status") || undefined;

    const requests = await listRequestsForUser(user.id, { role, status });
    return jsonOk({ requests });
  } catch (err) {
    return handleRouteError(err, "خطا در دریافت لیست درخواست‌ها.");
  }
}
