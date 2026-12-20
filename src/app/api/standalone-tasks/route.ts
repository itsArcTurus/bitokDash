import { z } from "zod";
import {
  getCurrentSystemUser,
  handleRouteError,
  jsonErr,
  jsonOk,
} from "@/lib/system-auth";
import {
  createStandaloneTask,
  listStandaloneTasksForUser,
} from "@/lib/standalone-tasks";

const CreateStandaloneSchema = z.object({
  bitId: z.string().min(1).nullable().optional(),
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(2000).optional().default(""),
  assigneeId: z.string().min(1).nullable().optional(),
  dueAt: z.string().nullable().optional(),
});

export async function GET(req: Request) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const deletedOnly = new URL(req.url).searchParams.get("deleted") === "true";
    const tasks = await listStandaloneTasksForUser(user.id, { deletedOnly, termId:new URL(req.url).searchParams.get("termId") });
    return jsonOk({ tasks });
  } catch (err) {
    return handleRouteError(err, "خطا در دریافت تسک‌های تکی.");
  }
}

export async function POST(req: Request) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const body = await req.json().catch(() => null);
    const parsed = CreateStandaloneSchema.safeParse(body);
    if (!parsed.success) {
      return jsonErr("اطلاعات تسک تکی معتبر نیست.", 400);
    }

    const id = await createStandaloneTask({
      actorId: user.id,
      ...parsed.data,
    });
    return jsonOk({ id }, 201);
  } catch (err) {
    return handleRouteError(err, "خطا در ثبت تسک تکی.");
  }
}
