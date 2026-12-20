import { z } from "zod";
import {
  getCurrentSystemUser,
  handleRouteError,
  jsonErr,
  jsonOk,
} from "@/lib/system-auth";
import { createEventTask, listTasksForUser } from "@/lib/system-tasks";

const CreateEventTaskSchema = z.object({
  prereqId:z.string().min(1).optional(),
  parentTaskId: z.string().min(1).nullable().optional(),
  roleId: z.string().min(1).nullable().optional(),
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(2000).optional().default(""),
  assigneeId: z.string().min(1).nullable().optional(),
  dueAt: z.string().nullable().optional(),
});

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const { id } = await context.params;
    const tasks = await listTasksForUser(user.id, { eventId: id });
    return jsonOk({ tasks });
  } catch (err) {
    return handleRouteError(err, "خطا در دریافت تسک‌های ایونت.");
  }
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const { id } = await context.params;
    const body = await req.json().catch(() => null);
    const parsed = CreateEventTaskSchema.safeParse(body);
    if (!parsed.success) {
      return jsonErr("اطلاعات تسک معتبر نیست.", 400);
    }

    const taskId = await createEventTask({
      actorId: user.id,
      eventId: id,
      ...parsed.data,
    });

    return jsonOk({ id: taskId }, 201);
  } catch (err) {
    return handleRouteError(err, "خطا در ایجاد تسک.");
  }
}
