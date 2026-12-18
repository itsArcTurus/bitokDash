import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { systemDb } from "@/db/system-db";
import { circleMemberships, systemUsers } from "@/db/system-schema";
import {
  getCurrentSystemUser,
  handleRouteError,
  jsonErr,
  jsonOk,
} from "@/lib/system-auth";
import { getCirclePermissions } from "@/lib/system-permissions";
import { addCircleMember } from "@/lib/system-structure";

const AddMemberSchema = z.object({
  userId: z.string().min(1),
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
    if (!perms.canView) return jsonErr("دسترسی به اعضای این Circle ندارید.", 403);

    const rows = await systemDb
      .select({
        id: circleMemberships.id,
        circleId: circleMemberships.circleId,
        userId: circleMemberships.userId,
        joinedAt: circleMemberships.joinedAt,
        leftAt: circleMemberships.leftAt,
        username: systemUsers.username,
        fullName: systemUsers.fullName,
        isActiveUser: systemUsers.isActive,
      })
      .from(circleMemberships)
      .innerJoin(systemUsers, eq(systemUsers.id, circleMemberships.userId))
      .where(eq(circleMemberships.circleId, id))
      .orderBy(desc(circleMemberships.joinedAt));

    return jsonOk({ members: perms.canManageCircle?rows:rows.filter(r=>!r.leftAt).map(({userId,fullName})=>({userId,fullName})) });
  } catch (err) {
    return handleRouteError(err, "خطا در دریافت لیست اعضا.");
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
    const parsed = AddMemberSchema.safeParse(body);
    if (!parsed.success) {
      return jsonErr("شناسهٔ کاربر معتبر نیست.", 400);
    }

    await addCircleMember({
      actorId: user.id,
      circleId: id,
      userId: parsed.data.userId,
    });

    return jsonOk({ ok: true }, 201);
  } catch (err) {
    return handleRouteError(err, "خطا در افزودن عضو.");
  }
}
