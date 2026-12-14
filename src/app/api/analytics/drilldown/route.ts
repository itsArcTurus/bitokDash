import { getAuthedContextWithPerms, jsonErr, jsonOk } from "@/lib/api-helpers";
import { getHydratedTasks } from "@/lib/task-queries";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const ctx = await getAuthedContextWithPerms(searchParams.get("termId"));
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);

  const kind = searchParams.get("kind") || "open";
  const value = searchParams.get("value") || "";

  const allTasks = await getHydratedTasks({
    associationId: ctx.association.id,
    termId: ctx.activeTerm?.id,
  });

  let filtered = allTasks;
  if (kind === "open") {
    filtered = allTasks.filter(
      (t) =>
        t.status === "in_progress" ||
        t.status === "pause_requested" ||
        t.status === "blocked"
    );
  } else if (kind === "overdue") {
    filtered = allTasks.filter((t) => t.relativeDeadline.isOverdue);
  } else if (kind === "attention") {
    filtered = allTasks.filter(
      (t) => t.status === "blocked" || t.status === "pause_requested"
    );
  } else if (kind === "completed") {
    filtered = allTasks.filter((t) => t.status === "completed");
  } else if (kind === "bit" && value) {
    filtered = allTasks.filter((t) => t.bitId === value);
  } else if (kind === "tag" && value) {
    filtered = allTasks.filter((t) => t.tags.some((tg) => tg.id === value));
  } else if (kind === "member" && value) {
    // Privacy guard: only Secretary or Coordinator of the member's bit can drill down into a member
    if (!ctx.permissions.canViewAnyWorkload) {
      return jsonErr("عدم دسترسی به جزئیات عملکرد فردی.", 403);
    }
    filtered = allTasks.filter((t) => {
      if (t.assigneeId !== value) return false;
      if (ctx.permissions.isSecretary) return true;
      return ctx.permissions.canViewWorkloadForBit(t.bitId);
    });
  } else if (kind === "reason" && value) {
    const [rKind, rCat] = value.split(":");
    filtered = allTasks.filter((t) => {
      if (rKind === "block") return t.status === "blocked" && (t.blockCategory || "other") === rCat;
      if (rKind === "pause") return t.status === "pause_requested" && (t.pauseCategory || "other") === rCat;
      if (rKind === "cancel") return t.status === "cancelled" && (t.cancelCategory || "other") === rCat;
      return false;
    });
  }

  return jsonOk({ tasks: filtered });
}
