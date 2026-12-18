import { z } from "zod";
import {
  getCurrentSystemUser,
  handleRouteError,
  jsonErr,
  jsonOk,
} from "@/lib/system-auth";
import { resolveTaskRequest } from "@/lib/system-tasks";

const ResolveRequestSchema = z.object({
  decision: z.enum(["approved", "rejected", "reassigned"]),
  decisionNote: z.string().trim().max(1000).optional(),
  newAssigneeId: z.string().min(1).optional(),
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
    const parsed = ResolveRequestSchema.safeParse(body);
    if (!parsed.success) {
      return jsonErr("تصمیم درخواست معتبر نیست.", 400);
    }

    await resolveTaskRequest({
      actorId: user.id,
      requestId: id,
      decision: parsed.data.decision,
      decisionNote: parsed.data.decisionNote,
      newAssigneeId: parsed.data.newAssigneeId,
    });

    return jsonOk({ ok: true, decision: parsed.data.decision });
  } catch (err) {
    return handleRouteError(err, "خطا در تعیین تکلیف درخواست.");
  }
}
