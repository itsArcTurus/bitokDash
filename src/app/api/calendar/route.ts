import {
  getCurrentSystemUser,
  handleRouteError,
  jsonErr,
  jsonOk,
} from "@/lib/system-auth";
import { formatJalali } from "@/lib/jalali";
import { listMeetingsForUser } from "@/lib/system-meetings";
import { listTasksForUser } from "@/lib/system-tasks";

export async function GET(req: Request) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const { searchParams } = new URL(req.url);
    const from = searchParams.get("from") || undefined;
    const to = searchParams.get("to") || undefined;
    const circleId = searchParams.get("circleId") || undefined;

    const fromDate = from ? new Date(from) : null;
    const toDate = to ? new Date(to) : null;

    const [meetingsList, tasksList] = await Promise.all([
      listMeetingsForUser(user.id, { from, to, circleId,termId:searchParams.get("termId")||undefined }),
      listTasksForUser(user.id, { eventId: circleId, termId:searchParams.get("termId")||undefined }),
    ]);

    const taskEvents = tasksList
      .filter((t) => {
        if (!t.dueAt || t.status === "cancelled") return false;
        const d = new Date(t.dueAt);
        if (Number.isNaN(d.getTime())) return false;
        if (fromDate && !Number.isNaN(fromDate.getTime()) && d < fromDate) return false;
        if (toDate && !Number.isNaN(toDate.getTime()) && d > toDate) return false;
        return true;
      })
      .map((t) => ({
        id: `task-${t.id}`,
        kind: "task_deadline" as const,
        entityId: t.id,
        title: t.title,
        date: t.dueAt!,
        jalaliDate: formatJalali(t.dueAt, "long"),
        circleId: t.eventId,
        circleTitle: t.eventTitle,
        status: t.status,
        assigneeName: t.assigneeName,
      }));

    const meetingEvents = meetingsList.map((m) => ({
      id: `meeting-${m.id}`,
      kind: "meeting" as const,
      entityId: m.id,
      title: m.title,
      date: m.startsAt,
      jalaliDate: formatJalali(m.startsAt, "long"),
      durationMinutes: m.durationMinutes,
      location: m.location,
      circleId: m.circleId,
      circleTitle: m.circleTitle,
      audienceType: m.audienceType,
      myStatus: m.myStatus,
    }));

    const items = [...meetingEvents, ...taskEvents].sort((a, b) =>
      a.date.localeCompare(b.date)
    );

    return jsonOk({
      items,
      meetings: meetingsList,
      tasks: taskEvents,
    });
  } catch (err) {
    return handleRouteError(err, "خطا در دریافت تقویم انجمن.");
  }
}
