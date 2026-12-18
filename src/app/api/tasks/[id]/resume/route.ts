import {
  getCurrentSystemUser,
  handleRouteError,
  jsonErr,
  jsonOk,
} from "@/lib/system-auth";
import { resumeEventTask } from "@/lib/system-tasks";

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const { id } = await context.params;
    await resumeEventTask({ actorId: user.id, taskId: id });
    return jsonOk({ ok: true, status: "in_progress" });
  } catch (err) {
    return handleRouteError(err, "خطا در ازسرگیری تسک.");
  }
}
