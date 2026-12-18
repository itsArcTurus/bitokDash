import { z } from "zod";
import {
  getCurrentSystemUser,
  handleRouteError,
  jsonErr,
  jsonOk,
} from "@/lib/system-auth";
import { submitTaskRequest } from "@/lib/system-tasks";

const SubmitRequestSchema = z.object({
  kind: z.enum(["pause", "withdrawal"]),
  reason: z.string().trim().min(2).max(1000),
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
    const parsed = SubmitRequestSchema.safeParse(body);
    if (!parsed.success) {
      return jsonErr("نوع درخواست و دلیل آن باید مشخص شوند.", 400);
    }

    const requestId = await submitTaskRequest({
      actorId: user.id,
      taskId: id,
      kind: parsed.data.kind,
      reason: parsed.data.reason,
    });

    return jsonOk({ id: requestId, status: "pending" }, 201);
  } catch (err) {
    return handleRouteError(err, "خطا در ثبت درخواست.");
  }
}
