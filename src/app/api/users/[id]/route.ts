import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { systemDb } from "@/db/system-db";
import { circles, systemAudit, systemUsers } from "@/db/system-schema";
import {
  getCurrentSystemUser,
  handleRouteError,
  hashPassword,
  jsonErr,
  jsonOk,
} from "@/lib/system-auth";
import { getAssociationRoot, isSystemSecretary } from "@/lib/system-permissions";

const UpdateUserSchema = z.object({
  fullName: z.string().trim().min(2).max(80).optional(),
  isActive: z.boolean().optional(),
  password: z.string().min(6).max(120).optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const actor = await getCurrentSystemUser();
  if (!actor) return jsonErr("احراز هویت نشده‌اید.", 401);
  if (!(await isSystemSecretary(actor.id))) {
    return jsonErr("فقط دبیر انجمن مجاز به ویرایش کاربران است.", 403);
  }

  try {
    const { id } = await context.params;
    const body = await req.json().catch(() => null);
    const parsed = UpdateUserSchema.safeParse(body);
    if (!parsed.success) {
      return jsonErr("مقادیر ارسالی معتبر نیست.", 400);
    }

    const [target] = await systemDb
      .select()
      .from(systemUsers)
      .where(eq(systemUsers.id, id));
    if (!target) return jsonErr("کاربر یافت نشد.", 404);

    if (parsed.data.isActive === false) {
      const [ownedActive] = await systemDb
        .select({ id: circles.id, title: circles.title })
        .from(circles)
        .where(and(eq(circles.ownerId, id), eq(circles.status, "active")));
      if (ownedActive) {
        return jsonErr(
          `پیش از غیرفعال‌کردن کاربر باید Owner دایرهٔ «${ownedActive.title}» جایگزین شود.`,
          409
        );
      }
    }

    const nextFullName = parsed.data.fullName ?? target.fullName;
    const nextActive = parsed.data.isActive ?? target.isActive;
    const nextHash = parsed.data.password
      ? await hashPassword(parsed.data.password)
      : target.passwordHash;

    const root = await getAssociationRoot();
    const now = new Date().toISOString();

    await systemDb.transaction(async (tx) => {
      await tx
        .update(systemUsers)
        .set({
          fullName: nextFullName,
          isActive: nextActive,
          passwordHash: nextHash,
        })
        .where(eq(systemUsers.id, id));
      await tx.insert(systemAudit).values({
        id: crypto.randomUUID(),
        circleId: root?.id ?? null,
        actorId: actor.id,
        entityType: "user",
        entityId: id,
        action: "user.updated",
        beforeJson: JSON.stringify({
          fullName: target.fullName,
          isActive: target.isActive,
        }),
        afterJson: JSON.stringify({ fullName: nextFullName, isActive: nextActive }),
        createdAt: now,
      });
    });

    return jsonOk({
      user: {
        id: target.id,
        username: target.username,
        fullName: nextFullName,
        isActive: nextActive,
      },
    });
  } catch (err) {
    return handleRouteError(err, "خطا در ویرایش کاربر.");
  }
}
