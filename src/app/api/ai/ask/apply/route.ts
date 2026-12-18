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
import {
  assignEventTask,
  completeEventTask,
  createEventTask,
  submitTaskRequest,
} from "@/lib/system-tasks";

const SubtaskItemSchema = z.object({
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(500).optional().default(""),
  assigneeId: z.string().min(1).nullable().optional().default(null),
});

const ApplyActionSchema = z.discriminatedUnion("type", [
  z.object({
    id: z.string().optional(),
    type: z.literal("create_subtasks"),
    taskId: z.string().min(1),
    subtasks: z.array(SubtaskItemSchema).min(1).max(10),
  }),
  z.object({
    id: z.string().optional(),
    type: z.literal("create_tasks"),
    eventId: z.string().min(1),
    tasks: z.array(SubtaskItemSchema).min(1).max(10),
  }),
  z.object({
    id: z.string().optional(),
    type: z.literal("assign_task"),
    taskId: z.string().min(1),
    assigneeId: z.string().min(1).nullable(),
  }),
  z.object({
    id: z.string().optional(),
    type: z.literal("complete_task"),
    taskId: z.string().min(1),
  }),
  z.object({
    id: z.string().optional(),
    type: z.literal("submit_request"),
    taskId: z.string().min(1),
    kind: z.enum(["pause", "withdrawal"]),
    reason: z.string().trim().min(2).max(1000),
  }),
]);

const ApplyRequestSchema = z.object({
  actions: z.array(ApplyActionSchema).min(1).max(10),
});

export async function POST(req: Request) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const body = await req.json().catch(() => null);
    const parsed = ApplyRequestSchema.safeParse(body);
    if (!parsed.success) {
      return jsonErr("فهرست اقدامات ارسالی معتبر نیست.", 400);
    }

    const results: Array<{
      id?: string;
      type: string;
      ok: boolean;
      createdIds?: string[];
      error?: string;
    }> = [];

    for (const action of parsed.data.actions) {
      try {
        if (action.type === "create_subtasks") {
          const [parent] = await systemDb
            .select({
              id: eventTasks.id,
              eventId: eventTasks.eventId,
              roleId: eventTasks.roleId,
            })
            .from(eventTasks)
            .where(eq(eventTasks.id, action.taskId));
          if (!parent) throw new Error("تسک والد یافت نشد.");

          const createdIds: string[] = [];
          for (const st of action.subtasks) {
            const newId = await createEventTask({
              actorId: user.id,
              eventId: parent.eventId,
              parentTaskId: parent.id,
              roleId: parent.roleId,
              title: st.title,
              description: st.description,
              assigneeId: st.assigneeId ?? null,
            });
            createdIds.push(newId);
          }
          results.push({ id: action.id, type: action.type, ok: true, createdIds });
        } else if (action.type === "create_tasks") {
          const createdIds: string[] = [];
          for (const t of action.tasks) {
            const newId = await createEventTask({
              actorId: user.id,
              eventId: action.eventId,
              title: t.title,
              description: t.description,
              assigneeId: t.assigneeId ?? null,
            });
            createdIds.push(newId);
          }
          results.push({ id: action.id, type: action.type, ok: true, createdIds });
        } else if (action.type === "assign_task") {
          await assignEventTask({
            actorId: user.id,
            taskId: action.taskId,
            assigneeId: action.assigneeId,
          });
          results.push({ id: action.id, type: action.type, ok: true });
        } else if (action.type === "complete_task") {
          await completeEventTask({
            actorId: user.id,
            taskId: action.taskId,
          });
          results.push({ id: action.id, type: action.type, ok: true });
        } else if (action.type === "submit_request") {
          const reqId = await submitTaskRequest({
            actorId: user.id,
            taskId: action.taskId,
            kind: action.kind,
            reason: action.reason,
          });
          results.push({
            id: action.id,
            type: action.type,
            ok: true,
            createdIds: [reqId],
          });
        }
      } catch (actionErr) {
        results.push({
          id: action.id,
          type: action.type,
          ok: false,
          error:
            actionErr instanceof Error ? actionErr.message : "اجرای اقدام ناموفق بود.",
        });
      }
    }

    const appliedCount = results.filter((r) => r.ok).length;
    return jsonOk({ appliedCount, results });
  } catch (err) {
    return handleRouteError(err, "خطا در اعمال اقدامات پیشنهادی.");
  }
}
