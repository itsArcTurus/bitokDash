import { z } from "zod";
import { getCurrentSystemUser, handleRouteError, jsonErr, jsonOk } from "@/lib/system-auth";
import { moveTasksToRole } from "@/lib/system-tasks";

const schema = z.object({ taskIds: z.array(z.string().min(1)).min(1).max(100), roleId: z.string().min(1).nullable(), beforeId: z.string().min(1).nullable().optional() });
export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);
  try {
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return jsonErr("انتخاب تسک‌ها یا تیم مقصد معتبر نیست.", 400);
    const { id } = await context.params;
    await moveTasksToRole({ actorId: user.id, eventId: id, ...parsed.data });
    return jsonOk({ ok: true });
  } catch (error) {
    return handleRouteError(error, "انتقال تسک‌ها انجام نشد.");
  }
}
