import { z } from "zod";
import {
  getCurrentSystemUser,
  handleRouteError,
  jsonErr,
  jsonOk,
} from "@/lib/system-auth";
import {
  deleteStandaloneTask,
  updateStandaloneTask,
} from "@/lib/standalone-tasks";

const PatchStandaloneSchema = z.object({
  action: z
    .enum(["complete", "pause", "resume", "cancel", "assign", "edit", "restore"])
    .optional(),
  title: z.string().trim().min(1).max(160).optional(),
  description: z.string().trim().max(2000).optional(),
  dueAt: z.string().nullable().optional(),
  assigneeId: z.string().min(1).nullable().optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const { id } = await context.params;
    const body = await req.json().catch(() => null);
    const parsed = PatchStandaloneSchema.safeParse(body);
    if (!parsed.success) {
      return jsonErr("اطلاعات ویرایش تسک معتبر نیست.", 400);
    }

    await updateStandaloneTask({
      actorId: user.id,
      taskId: id,
      ...parsed.data,
    });
    return jsonOk({ ok: true });
  } catch (err) {
    return handleRouteError(err, "خطا در به‌روزرسانی تسک تکی.");
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const { id } = await context.params;
    await deleteStandaloneTask(user.id, id);
    return jsonOk({ ok: true });
  } catch (err) {
    return handleRouteError(err, "خطا در حذف تسک تکی.");
  }
}
