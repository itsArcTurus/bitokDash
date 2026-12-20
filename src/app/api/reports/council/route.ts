import { systemDb } from "@/db/system-db";
import { systemTerms } from "@/db/system-schema";
import {
  getCurrentSystemUser,
  handleRouteError,
  jsonErr,
  jsonOk,
} from "@/lib/system-auth";
import { formatJalali } from "@/lib/jalali";
import {
  getAssociationRoot,
  getVisibleCirclesForUser,
  isSystemSecretary,
} from "@/lib/system-permissions";
import { listTasksForUser } from "@/lib/system-tasks";
import { listStandaloneTasksForUser } from "@/lib/standalone-tasks";

export async function GET(req: Request) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const termId = new URL(req.url).searchParams.get("termId");
    const [root, isSecretary, entries, visibleEventTasks, visibleStandalone, termsRows] =
      await Promise.all([
        getAssociationRoot(),
        isSystemSecretary(user.id),
        getVisibleCirclesForUser(user.id),
        listTasksForUser(user.id),
        listStandaloneTasksForUser(user.id),
        systemDb.select().from(systemTerms),
      ]);

    const activeTerm =
      (termId ? termsRows.find((t) => t.id === termId) : undefined) ??
      termsRows.find((t) => t.isActive) ??
      termsRows[0];

    const nowMs = Date.now();
    const circleById = new Map(entries.map((e) => [e.circle.id, e]));

    const eventEntries = entries.filter(
      (e) =>
        (e.circle.kind === "event" || e.circle.kind === "workgroup") &&
        e.permissions.canView &&
        (!termId || termId === "legacy" ? true : !e.circle.termId || e.circle.termId === termId)
    );
    const filteredEventIdSet = new Set(eventEntries.map((e) => e.circle.id));
    const scopedEventTasks = visibleEventTasks.filter((t) =>
      filteredEventIdSet.has(t.eventId)
    );

    const allCombined = [
      ...scopedEventTasks.map((t) => ({
        title: t.title,
        status: t.status,
        dueAt: t.dueAt,
        completedAt: t.completedAt,
        eventId: t.eventId,
        scopeTitle: t.eventTitle,
      })),
      ...visibleStandalone.map((t) => ({
        title: t.title,
        status: t.status,
        dueAt: t.dueAt,
        completedAt: t.completedAt,
        eventId: t.bitId ?? "",
        scopeTitle: t.bitTitle,
      })),
    ];

    const activeNonCancelled = allCombined.filter((t) => t.status !== "cancelled");
    const total = activeNonCancelled.length;
    const completed = activeNonCancelled.filter((t) => t.status === "completed").length;
    const paused = activeNonCancelled.filter((t) => t.status === "paused").length;
    const open = activeNonCancelled.filter(
      (t) => t.status === "in_progress" || t.status === "unassigned"
    ).length;
    const cancelled = allCombined.filter((t) => t.status === "cancelled").length;
    const overdue = activeNonCancelled.filter(
      (t) => t.dueAt && t.status !== "completed" && new Date(t.dueAt).getTime() < nowMs
    ).length;

    const bitEntries = entries.filter((e) => {
      if (e.circle.kind !== "bit") return false;
      if (isSecretary || e.permissions.canView) return true;
      return eventEntries.some((ev) => ev.circle.parentId === e.circle.id);
    });

    const bitSummaries = bitEntries.map((b) => {
      const childIds = new Set(
        eventEntries
          .filter((ev) => ev.circle.parentId === b.circle.id)
          .map((ev) => ev.circle.id)
      );
      const bTasks = activeNonCancelled.filter(
        (t) => childIds.has(t.eventId) || t.eventId === b.circle.id
      );
      const bCompleted = bTasks.filter((t) => t.status === "completed").length;
      const bActive = bTasks.filter((t) => t.status !== "completed").length;
      return {
        name: b.circle.title,
        total: bTasks.length,
        completed: bCompleted,
        active: bActive,
        progress:
          bTasks.length === 0 ? 0 : Math.round((bCompleted / bTasks.length) * 100),
      };
    });

    const eventSummaries = eventEntries.map((ev) => {
      const eTasks = scopedEventTasks.filter(
        (t) => t.eventId === ev.circle.id && t.status !== "cancelled"
      );
      const eCompleted = eTasks.filter((t) => t.status === "completed").length;
      const parentTitle = ev.circle.parentId
        ? circleById.get(ev.circle.parentId)?.circle.title
        : null;
      return {
        name: parentTitle ? `${ev.circle.title} (${parentTitle})` : ev.circle.title,
        total: eTasks.length,
        completed: eCompleted,
        progress:
          eTasks.length === 0 ? 0 : Math.round((eCompleted / eTasks.length) * 100),
      };
    });

    const highlights = activeNonCancelled
      .filter((t) => t.status === "completed")
      .slice(0, 12)
      .map((t) => ({
        title: t.title,
        bitName: t.scopeTitle,
        completedAtJalali: formatJalali(t.completedAt, "short"),
      }));

    const bottlenecks = activeNonCancelled
      .filter(
        (t) =>
          t.status === "paused" ||
          t.status === "unassigned" ||
          (t.dueAt && t.status !== "completed" && new Date(t.dueAt).getTime() < nowMs)
      )
      .slice(0, 12)
      .map((t) => ({
        title: t.title,
        bitName: t.scopeTitle,
        reason:
          t.status === "paused"
            ? "متوقف"
            : t.status === "unassigned"
              ? "بدون مسئول"
              : "عقب‌افتاده",
      }));

    const scopeLabel = isSecretary
      ? "گزارش جامع انجمن"
      : bitEntries.some((b) => b.permissions.canManageCircle)
        ? "گزارش طبقه‌بندی‌شده محدوده بیت‌های تحت مسئولیت"
        : eventEntries.some((e) => e.permissions.canManageCircle)
          ? "گزارش طبقه‌بندی‌شده رویدادهای تحت مدیریت"
          : entries.some((e) => e.mentoredRoleIds.length > 0)
            ? "گزارش نقش‌ها و تسک‌های تحت منتورینگ"
            : total > 0
              ? "گزارش فعالیت‌ها و تسک‌های شخصی"
              : "بدون تسک یا رویداد فعال در محدوده دسترسی شما";

    return jsonOk({
      report: {
        associationName: root?.title ?? "بیتوک",
        termName: activeTerm?.name ?? "دوره جاری",
        generatedAtJalali: formatJalali(new Date(), "long"),
        scopeLabel,
        summary: {
          total,
          completed,
          open,
          blocked: paused,
          cancelled,
          overdue,
        },
        bitSummaries,
        eventSummaries,
        highlights,
        bottlenecks,
      },
    });
  } catch (err) {
    return handleRouteError(err, "خطا در تهیه گزارش طبقه‌بندی‌شده.");
  }
}
