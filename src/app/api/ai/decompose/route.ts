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
import { getCirclePermissions } from "@/lib/system-permissions";
import { decomposeGoalToTasks } from "@/lib/ai/decomposer";
import {
  buildDecomposeContextFromV2Db,
  getV2AiConfigOverride,
} from "@/lib/ai/v2-context";

const DecomposeRequestSchema = z
  .object({
    goal: z.string().trim().min(6).max(1500),
    circleId: z.string().min(1).optional(),
    bitId: z.string().min(1).optional(),
    taskId: z.string().min(1).optional(),
    targetDeadline: z.string().nullable().optional(),
  })
  .refine((v) => Boolean(v.circleId || v.bitId || v.taskId), {
    message: "شناسهٔ دایره، ایونت یا تسک الزامی است.",
  });

export async function POST(req: Request) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const body = await req.json().catch(() => null);
    const parsed = DecomposeRequestSchema.safeParse(body);
    if (!parsed.success) {
      return jsonErr("لطفاً هدف یا مسئله را حداقل در چند کلمه شرح دهید.", 400);
    }

    let targetCircleId = parsed.data.circleId || parsed.data.bitId || "";
    let taskRoleId: string | null = null;
    let effectiveGoal = parsed.data.goal;

    if (parsed.data.taskId) {
      const [task] = await systemDb
        .select()
        .from(eventTasks)
        .where(eq(eventTasks.id, parsed.data.taskId));
      if (!task) return jsonErr("تسک یافت نشد.", 404);
      targetCircleId = task.eventId;
      taskRoleId = task.roleId;
      effectiveGoal = `شکستن تسک «${task.title}»${task.description ? ` (${task.description})` : ""} به زیرتسک‌های ساده‌تر و عملیاتی: ${parsed.data.goal}`;
    }

    const perms = await getCirclePermissions(user.id, targetCircleId);
    if (!perms) return jsonErr("Circle یافت نشد.", 404);

    const allowedAsMentor =
      Boolean(parsed.data.taskId) &&
      Boolean(taskRoleId) &&
      perms.canManageRole(taskRoleId!);

    if (!perms.canManageCircle && !allowedAsMentor) {
      return jsonErr("شما مجوز تولید تسک برای این دایره یا نقش را ندارید.", 403);
    }

    const [{ context, isSecretary, coordinatedBitIds }, configOverride] =
      await Promise.all([
        buildDecomposeContextFromV2Db({
          actorId: user.id,
          circleId: targetCircleId,
          goal: effectiveGoal,
          targetDueAt: parsed.data.targetDeadline ?? null,
        }),
        getV2AiConfigOverride(),
      ]);

    const result = await decomposeGoalToTasks({
      goal: effectiveGoal,
      bitName: context.primaryBit.name,
      bitDescription: context.primaryBit.description,
      associationName: context.associationName,
      associationDescription: context.associationDescription,
      allBits: context.allBits,
      existingTaskTitles: context.existingTaskTitles,
      eventTagName: context.eventTagName,
      targetDeadline: parsed.data.targetDeadline ?? undefined,
      groundedContext: context,
      isSecretary,
      coordinatedBitIds,
      configOverride,
    });

    return jsonOk(result);
  } catch (err) {
    return handleRouteError(err, "خطا در تحلیل هوشمند هدف.");
  }
}
