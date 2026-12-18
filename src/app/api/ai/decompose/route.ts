import { z } from "zod";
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
    targetDeadline: z.string().nullable().optional(),
  })
  .refine((v) => Boolean(v.circleId || v.bitId), {
    message: "شناسهٔ دایره یا ایونت الزامی است.",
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

    const targetCircleId = (parsed.data.circleId || parsed.data.bitId)!;
    const perms = await getCirclePermissions(user.id, targetCircleId);
    if (!perms) return jsonErr("Circle یافت نشد.", 404);
    if (!perms.canManageCircle) {
      return jsonErr("شما مجوز تولید تسک برای این دایره را ندارید.", 403);
    }

    const [{ context, isSecretary, coordinatedBitIds }, configOverride] =
      await Promise.all([
        buildDecomposeContextFromV2Db({
          actorId: user.id,
          circleId: targetCircleId,
          targetDueAt: parsed.data.targetDeadline ?? null,
        }),
        getV2AiConfigOverride(),
      ]);

    const result = await decomposeGoalToTasks({
      goal: parsed.data.goal,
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
