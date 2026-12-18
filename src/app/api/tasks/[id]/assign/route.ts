import { z } from "zod";
import {
  getCurrentSystemUser,
  handleRouteError,
  jsonErr,
  jsonOk,
} from "@/lib/system-auth";
import { assignEventTask } from "@/lib/system-tasks";

const AssignSchema = z.object({
  assigneeId: z.string().min(1).nullable(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const { id } = await context.params;
    const body = await req.json().catch(() => null);
    const parsed = AssignSchema.safeParse(body);
    if (!parsed.success) {
      return jsonErr("شناسهٔ مسئول معتبر نیست.", 400);
    }

    await assignEventTask({
      actorId: user.id,
      taskId: id,
      assigneeId: parsed.data.assigneeId,
    });

    return jsonOk({ ok: true });
  } catch (err) {
    return handleRouteError(err, "خطا در تغییر مسئول تسک.");
  }
}
