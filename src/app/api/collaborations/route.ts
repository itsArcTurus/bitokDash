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

const CreateCollabSchema = z.object({
  eventId: z.string().min(1),
  requestingBitId: z.string().min(1),
  providingBitId: z.string().min(1),
  mode: z.enum(["outsourcing", "mentorship"]),
  representativeId: z.string().min(1).nullable().optional(),
  description: z.string().trim().min(2).max(1500),
});

export async function GET(req: Request) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const { searchParams } = new URL(req.url);
    const circleId = searchParams.get("circleId") || undefined;
    const list = await listCollaborationsForUser(user.id, { circleId });
    return jsonOk({ collaborations: list });
  } catch (err) {
    return handleRouteError(err, "خطا در دریافت همکاری‌های بین‌بیتی.");
  }
}

export async function POST(req: Request) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const body = await req.json().catch(() => null);
    const parsed = CreateCollabSchema.safeParse(body);
    if (!parsed.success) {
      return jsonErr("اطلاعات همکاری معتبر نیست.", 400);
    }

    const id = await createCollaboration({
      actorId: user.id,
      ...parsed.data,
    });

    return jsonOk({ id }, 201);
  } catch (err) {
    return handleRouteError(err, "خطا در ثبت همکاری بین‌بیتی.");
  }
}
