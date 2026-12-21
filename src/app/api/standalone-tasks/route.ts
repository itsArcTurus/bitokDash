import { z } from "zod";
import {
  getCurrentSystemUser,
  handleRouteError,
  jsonErr,
  jsonOk,
} from "@/lib/system-auth";
import {
  createStandaloneTask,
  updateBitSteps,
  reorderBitWork,
  listStandaloneTasksForUser,
} from "@/lib/standalone-tasks";

const CreateStandaloneSchema = z.object({
  steps: z.array(z.object({ title: z.string().trim().min(1).max(160), assigneeId: z.string().min(1) })).max(30).optional(),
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

const stepAction = z.union([z.object({ add: z.object({ title: z.string().trim().min(1).max(160), assigneeId: z.string().min(1), requiresId: z.string().min(1).nullable().optional() }) }), z.object({ beforeId: z.string().min(1) }), z.object({ remove: z.string().min(1) }), z.object({ stepId: z.string().min(1), requiresId: z.string().min(1).nullable() }), z.object({ complete: z.string() }), z.object({ order: z.array(z.string()).max(30) })]);
export async function PATCH(req: Request) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);
  try {
    const parsed = z.object({ taskId: z.string().min(1), action: stepAction }).safeParse(await req.json().catch(() => null));
    if (!parsed.success) return jsonErr("درخواست تغییر ترتیب یا تکمیل معتبر نیست.", 400);
    const input = parsed.data;
    if ("beforeId" in input.action) await reorderBitWork(user.id, input.taskId, input.action.beforeId);
    else await updateBitSteps(user.id, input.taskId, input.action);
    return jsonOk({ ok: true });
  } catch (error) {
    return handleRouteError(error, "تغییر گام انجام نشد.");
  }
}
