import { desc } from "drizzle-orm";
import { systemDb } from "@/db/system-db";
import { circles, systemAudit, systemUsers } from "@/db/system-schema";
import {
  getCurrentSystemUser,
  handleRouteError,
  jsonErr,
  jsonOk,
} from "@/lib/system-auth";
import {
  getVisibleCirclesForUser,
  isSystemSecretary,
} from "@/lib/system-permissions";
import { listTasksForUser } from "@/lib/system-tasks";

export async function GET() {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const [isSecretary, entries, usersRows, allCircles, rawLogs, visibleTasks] =
      await Promise.all([
        isSystemSecretary(user.id),
        getVisibleCirclesForUser(user.id),
        systemDb
          .select({ id: systemUsers.id, fullName: systemUsers.fullName })
          .from(systemUsers),
        systemDb
          .select({ id: circles.id, title: circles.title })
          .from(circles),
        systemDb
          .select()
          .from(systemAudit)
          .orderBy(desc(systemAudit.createdAt))
          .limit(200),
        listTasksForUser(user.id),
      ]);

    const managedCircleIds = new Set(
      entries
        .filter((e) => e.permissions.canManageCircle)
        .map((e) => e.circle.id)
    );
    const visibleTaskIds = new Set(visibleTasks.map((t) => t.id));
    const userMap = new Map(usersRows.map((u) => [u.id, u.fullName]));
    const circleMap = new Map(allCircles.map((c) => [c.id, c.title]));

    const logs = rawLogs
      .filter((log) => {
        if (isSecretary) return true;
        if (log.circleId && managedCircleIds.has(log.circleId)) return true;
        if (log.entityType === "task" && visibleTaskIds.has(log.entityId)) {
          return true;
        }
        return false;
      })
      .slice(0, 100)
      .map((log) => ({
        id: log.id,
        circleId: log.circleId,
        circleTitle: log.circleId ? circleMap.get(log.circleId) ?? "" : "",
        entityType: log.entityType,
        entityId: log.entityId,
        action: log.action,
        metadataJson: log.afterJson ?? log.beforeJson ?? "{}",
        createdAt: log.createdAt,
        actorName: log.actorId ? userMap.get(log.actorId) ?? "سیستم" : "سیستم",
      }));

    return jsonOk({ logs });
  } catch (err) {
    return handleRouteError(err, "خطا در دریافت تاریخچه تغییرات.");
  }
}
