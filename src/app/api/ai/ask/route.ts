import { z } from "zod";
import { askBitokAssistant } from "@/lib/ai/assistant";
import {
  buildV2AssistantContext,
  getV2AiConfigOverride,
} from "@/lib/ai/v2-context";
import {
  getCurrentSystemUser,
  handleRouteError,
  jsonErr,
  jsonOk,
} from "@/lib/system-auth";

const AskRequestSchema = z.object({
  message: z.string().trim().min(2).max(1500),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().trim().min(1).max(2000),
      })
    )
    .max(12)
    .optional(),
  context: z
    .object({
      circleId: z.string().min(1).optional(),
      taskId: z.string().min(1).optional(),
    })
    .optional(),
});

export async function POST(req: Request) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const body = await req.json().catch(() => null);
    const parsed = AskRequestSchema.safeParse(body);
    if (!parsed.success) {
      return jsonErr("سؤال یا درخواست شما معتبر نیست.", 400);
    }

    const [assistantCtx, configOverride] = await Promise.all([
      buildV2AssistantContext({
        actorId: user.id,
        actorFullName: user.fullName,
        focusedCircleId: parsed.data.context?.circleId,
        focusedTaskId: parsed.data.context?.taskId,
      }),
      getV2AiConfigOverride(),
    ]);

    const result = await askBitokAssistant({
      context: assistantCtx,
      message: parsed.data.message,
      history: parsed.data.history,
      configOverride,
    });

    return jsonOk(result);
  } catch (err) {
    return handleRouteError(err, "خطا در پردازش پرسش دستیار هوشمند.");
  }
}
