import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import {
  associationMemberships,
  bitMemberships,
  bits,
  tasks,
  users,
} from "@/db/schema";
import { getAuthedContextWithPerms, jsonErr, jsonOk } from "@/lib/api-helpers";
import { computeAuthorizedWorkload } from "@/lib/workload-analytics";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const ctx = await getAuthedContextWithPerms(searchParams.get("termId"));
  if (!ctx) return jsonErr("احراز هویت نشده‌اید.", 401);

  if (!ctx.permissions.canViewAnyWorkload) {
    return jsonErr(
      "آمار بار کاری اعضا فقط در اختیار دبیر انجمن و کوردینیتور مربوطه است.",
      403
    );
  }

  const bitFilterId = searchParams.get("bitId");
  if (bitFilterId && !ctx.permissions.canViewWorkloadForBit(bitFilterId)) {
    return jsonErr("شما فقط به آمار اعضای بیت‌های تحت سرپرستی خود دسترسی دارید.", 403);
  }

  const members = await db
    .select({
      id: users.id,
      fullName: users.fullName,
      avatarColor: users.avatarColor,
    })
    .from(associationMemberships)
    .innerJoin(users, eq(users.id, associationMemberships.userId))
    .where(eq(associationMemberships.associationId, ctx.association.id));

  const assocBitMemberships = await db
    .select({
      userId: bitMemberships.userId,
      bitId: bitMemberships.bitId,
      role: bitMemberships.role,
    })
    .from(bitMemberships)
    .innerJoin(bits, eq(bits.id, bitMemberships.bitId))
    .where(eq(bits.associationId, ctx.association.id));

  const termTasks = ctx.activeTerm
    ? await db
        .select({
          id: tasks.id,
          bitId: tasks.bitId,
          assigneeId: tasks.assigneeId,
          status: tasks.status,
          deadline: tasks.deadline,
          deletedAt: tasks.deletedAt,
        })
        .from(tasks)
        .where(
          and(
            eq(tasks.associationId, ctx.association.id),
            eq(tasks.termId, ctx.activeTerm.id),
            isNull(tasks.deletedAt)
          )
        )
    : [];

  const result = computeAuthorizedWorkload({
    permissions: ctx.permissions,
    members,
    bitMemberships: assocBitMemberships,
    tasks: termTasks,
    bitFilterId,
  });

  if (result.forbidden) {
    return jsonErr("عدم دسترسی به آمار بار کاری.", 403);
  }

  return jsonOk(result);
}
