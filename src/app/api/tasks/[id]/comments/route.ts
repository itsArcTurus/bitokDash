import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { comments, tasks, taskTags } from "@/db/schema";
import { getAuthedContextWithPerms, jsonErr, jsonOk } from "@/lib/api-helpers";
import { createNotification } from "@/lib/audit";

const CommentSchema = z.object({
  content: z.string().trim().min(1).max(1500),
  kind: z.enum(["comment", "progress"]).optional().default("comment"),
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const ctx = await getAuthedContextWithPerms();
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);

  const { id: taskId } = await params;
  const [task] = await db
    .select()
    .from(tasks)
    .where(and(eq(tasks.id, taskId), eq(tasks.associationId, ctx.association.id), isNull(tasks.deletedAt)));
  if (!task) return jsonErr("تسک یافت نشد.", 404);

  const linkedTags = await db
    .select({ id: taskTags.tagId })
    .from(taskTags)
    .where(eq(taskTags.taskId, taskId));

  const canView = ctx.permissions.canViewTask(
    { bitId: task.bitId, assigneeId: task.assigneeId, tags: linkedTags },
    ctx.user.id
  );
  if (!canView && !ctx.permissions.canCommentOnTask(task.bitId)) {
    return jsonErr("شما مجوز ثبت کامنت روی این تسک را ندارید.", 403);
  }

  const body = await req.json();
  const parsed = CommentSchema.safeParse(body);
  if (!parsed.success) return jsonErr("متن کامنت نمی‌تواند خالی باشد.", 400);

  const now = new Date().toISOString();
  const comment = {
    id: crypto.randomUUID(),
    taskId,
    authorId: ctx.user.id,
    content: parsed.data.content,
    kind: parsed.data.kind,
    createdAt: now,
  };
  await db.insert(comments).values(comment);

  if (task.assigneeId && task.assigneeId !== ctx.user.id) {
    await createNotification({
      associationId: ctx.association.id,
      userId: task.assigneeId,
      type: "comment",
      taskId,
      title: "کامنت جدید روی تسک شما",
      body: `${ctx.user.fullName} روی «${task.title}» پیام گذاشت.`,
    });
  }

  return jsonOk(
    {
      comment: {
        ...comment,
        authorName: ctx.user.fullName,
        authorAvatarColor: ctx.user.avatarColor,
      },
    },
    201
  );
}
