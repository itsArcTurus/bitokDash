import { eq } from "drizzle-orm";
import { z } from "zod";
import { systemDb } from "@/db/system-db";
import { eventTasks } from "@/db/system-schema";
import {
  getCurrentSystemUser,
  handleRouteError,
  jsonErr,
  jsonOk,
} from "@/lib/system-auth";
import { createEventTask } from "@/lib/system-tasks";

const CreateSubtaskSchema = z.object({
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(2000).optional().default(""),
  assigneeId: z.string().min(1).nullable().optional(),
  dueAt: z.string().nullable().optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const { id } = await context.params;
    const [parent] = await systemDb
      .select({ id: eventTasks.id, eventId: eventTasks.eventId, roleId: eventTasks.roleId })
      .from(eventTasks)
      .where(eq(eventTasks.id, id));
    if (!parent) return jsonErr("تسک والد یافت نشد.", 404);

    const body = await req.json().catch(() => null);
    const parsed = CreateSubtaskSchema.safeParse(body);
    if (!parsed.success) {
      return jsonErr("اطلاعات زیرتسک معتبر نیست.", 400);
    }

    const subtaskId = await createEventTask({
      actorId: user.id,
      eventId: parent.eventId,
      parentTaskId: parent.id,
      roleId: parent.roleId,
      ...parsed.data,
    });

    return jsonOk({ id: subtaskId }, 201);
  } catch (err) {
    return handleRouteError(err, "خطا در ایجاد زیرتسک.");
  }
}
