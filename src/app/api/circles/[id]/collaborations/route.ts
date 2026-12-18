import { z } from "zod";
import {
  getCurrentSystemUser,
  handleRouteError,
  jsonErr,
  jsonOk,
} from "@/lib/system-auth";
import {
  createCollaboration,
  listCollaborationsForUser,
} from "@/lib/system-collaborations";

const CreateCircleCollabSchema = z.object({
  requestingBitId: z.string().min(1),
  providingBitId: z.string().min(1),
  mode: z.enum(["outsourcing", "mentorship"]),
  representativeId: z.string().min(1).nullable().optional(),
  description: z.string().trim().min(2).max(1500),
});

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const { id } = await context.params;
    const list = await listCollaborationsForUser(user.id, { circleId: id });
    return jsonOk({ collaborations: list });
  } catch (err) {
    return handleRouteError(err, "خطا در دریافت همکاری‌های این Circle.");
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
    const parsed = CreateCircleCollabSchema.safeParse(body);
    if (!parsed.success) {
      return jsonErr("اطلاعات همکاری معتبر نیست.", 400);
    }

    const collabId = await createCollaboration({
      actorId: user.id,
      eventId: id,
      ...parsed.data,
    });

    return jsonOk({ id: collabId }, 201);
  } catch (err) {
    return handleRouteError(err, "خطا در ثبت همکاری بین‌بیتی.");
  }
}
