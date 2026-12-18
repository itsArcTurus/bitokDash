import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { systemDb } from "@/db/system-db";
import { systemAudit, systemUsers } from "@/db/system-schema";
import {
  getCurrentSystemUser,
  handleRouteError,
  hashPassword,
  jsonErr,
  jsonOk,
} from "@/lib/system-auth";
import { getAssociationRoot, isSystemSecretary } from "@/lib/system-permissions";

const CreateUserSchema = z.object({
  username: z.string().trim().min(2).max(40),
  fullName: z.string().trim().min(2).max(80),
  password: z.string().min(6).max(120),
});

export async function GET(req: Request) {
  const actor = await getCurrentSystemUser();
  if (!actor) return jsonErr("احراز هویت نشده‌اید.", 401);

  const { searchParams } = new URL(req.url);
  const includeInactive =
    searchParams.get("includeInactive") === "1" &&
    (await isSystemSecretary(actor.id));

  const rows = await systemDb
    .select({
      id: systemUsers.id,
      username: systemUsers.username,
      fullName: systemUsers.fullName,
      isActive: systemUsers.isActive,
      createdAt: systemUsers.createdAt,
    })
    .from(systemUsers)
    .where(includeInactive ? undefined : eq(systemUsers.isActive, true))
    .orderBy(asc(systemUsers.fullName));

  return jsonOk({ users: rows });
}

export async function POST(req: Request) {
  const actor = await getCurrentSystemUser();
  if (!actor) return jsonErr("احراز هویت نشده‌اید.", 401);
  if (!(await isSystemSecretary(actor.id))) {
    return jsonErr("فقط دبیر انجمن می‌تواند کاربر جدید ایجاد کند.", 403);
  }

  try {
    const body = await req.json().catch(() => null);
    const parsed = CreateUserSchema.safeParse(body);
    if (!parsed.success) {
      return jsonErr("اطلاعات کاربر معتبر نیست.", 400);
    }

    const username = parsed.data.username.toLowerCase();
    const [dup] = await systemDb
      .select({ id: systemUsers.id })
      .from(systemUsers)
      .where(eq(systemUsers.username, username));
    if (dup) {
      return jsonErr("این نام کاربری قبلاً ثبت شده است.", 409);
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const passwordHash = await hashPassword(parsed.data.password);
    const root = await getAssociationRoot();

    await systemDb.transaction(async (tx) => {
      await tx.insert(systemUsers).values({
        id,
        username,
        passwordHash,
        fullName: parsed.data.fullName,
        isActive: true,
        createdAt: now,
      });
      await tx.insert(systemAudit).values({
        id: crypto.randomUUID(),
        circleId: root?.id ?? null,
        actorId: actor.id,
        entityType: "user",
        entityId: id,
        action: "user.created",
        afterJson: JSON.stringify({ username, fullName: parsed.data.fullName }),
        createdAt: now,
      });
    });

    return jsonOk(
      {
        user: {
          id,
          username,
          fullName: parsed.data.fullName,
          isActive: true,
          createdAt: now,
        },
      },
      201
    );
  } catch (err) {
    return handleRouteError(err, "خطا در ایجاد کاربر.");
  }
}
