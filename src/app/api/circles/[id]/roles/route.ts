import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { systemDb } from "@/db/system-db";
import { circleRoles, roleMembers, systemUsers } from "@/db/system-schema";
import {
  getCurrentSystemUser,
  handleRouteError,
  jsonErr,
  jsonOk,
} from "@/lib/system-auth";
import { getCirclePermissions } from "@/lib/system-permissions";
import { createCircleRole } from "@/lib/system-structure";

const CreateRoleSchema = z.object({
  title: z.string().trim().min(1).max(100),
  description: z.string().trim().max(500).optional(),
  mentorId: z.string().min(1).optional(),
});

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const { id } = await context.params;
    const perms = await getCirclePermissions(user.id, id);
    if (!perms) return jsonErr("Circle یافت نشد.", 404);
    if (!perms.canView) return jsonErr("دسترسی به نقش‌های این Circle ندارید.", 403);

    const [roles, usersRows] = await Promise.all([
      systemDb.select().from(circleRoles).where(eq(circleRoles.circleId, id)),
      systemDb
        .select({ id: systemUsers.id, fullName: systemUsers.fullName })
        .from(systemUsers),
    ]);

    const roleIds = roles.map((r) => r.id);
    const memberRows =
      roleIds.length > 0
        ? await systemDb
            .select()
            .from(roleMembers)
            .where(inArray(roleMembers.roleId, roleIds))
        : [];
    const userMap = new Map(usersRows.map((u) => [u.id, u.fullName]));

    return jsonOk({
      roles: roles.filter(r=>perms.canManageRole(r.id)||memberRows.some(m=>m.roleId===r.id&&!m.leftAt&&m.userId===user.id)).map((r) => ({
        ...r,
        mentorName: r.mentorId ? userMap.get(r.mentorId) ?? null : null,
        canManage: perms.canManageRole(r.id),
        members: memberRows
          .filter((m) => m.roleId === r.id && !m.leftAt)
          .map((m) => ({
            userId: m.userId,
            fullName: userMap.get(m.userId) ?? "",
            joinedAt: m.joinedAt,
          })),
      })),
    });
  } catch (err) {
    return handleRouteError(err, "خطا در دریافت نقش‌های کاری.");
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
    const parsed = CreateRoleSchema.safeParse(body);
    if (!parsed.success) {
      return jsonErr("اطلاعات نقش کاری معتبر نیست.", 400);
    }

    const roleId = await createCircleRole({
      actorId: user.id,
      circleId: id,
      title: parsed.data.title,
      description: parsed.data.description,
      mentorId: parsed.data.mentorId,
    });

    return jsonOk({ id: roleId }, 201);
  } catch (err) {
    return handleRouteError(err, "خطا در ایجاد نقش کاری.");
  }
}
