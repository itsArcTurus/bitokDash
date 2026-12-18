import { eq } from "drizzle-orm";
import { z } from "zod";
import { systemDb } from "@/db/system-db";
import { circles, systemUsers } from "@/db/system-schema";
import {
  bootstrapAssociation,
  initialBitSlugs,
  type InitialBitSlug,
} from "@/db/system-bootstrap";
import {
  createSystemSessionToken,
  handleRouteError,
  hashPassword,
  jsonErr,
  jsonOk,
  setSystemSessionCookie,
} from "@/lib/system-auth";

const UserInputSchema = z.object({
  username: z.string().trim().min(2).max(40),
  fullName: z.string().trim().min(2).max(80),
  password: z.string().min(6).max(120),
});

const BootstrapSchema = z.object({
  associationTitle: z.string().trim().min(2).max(100).optional(),
  secretary: z.union([z.object({ userId: z.string().min(1) }), UserInputSchema]),
  heads: z.record(
    z.enum(initialBitSlugs),
    z.union([z.object({ userId: z.string().min(1) }), UserInputSchema])
  ),
});

export async function POST(req: Request) {
  try {
    const [existing] = await systemDb
      .select({ id: circles.id })
      .from(circles)
      .where(eq(circles.kind, "association"));
    if (existing) {
      return jsonErr("انجمن قبلاً راه‌اندازی شده است.", 409);
    }

    const body = await req.json().catch(() => null);
    const parsed = BootstrapSchema.safeParse(body);
    if (!parsed.success) {
      return jsonErr("اطلاعات راه‌اندازی اولیه معتبر نیست.", 400);
    }

    const now = new Date().toISOString();

    async function ensureUser(
      spec: { userId: string } | z.infer<typeof UserInputSchema>
    ): Promise<{ id: string; username: string }> {
      if ("userId" in spec) {
        const [u] = await systemDb
          .select({ id: systemUsers.id, username: systemUsers.username })
          .from(systemUsers)
          .where(eq(systemUsers.id, spec.userId));
        if (!u) throw new Error("کاربر انتخاب‌شده در دیتابیس یافت نشد.");
        return u;
      }

      const normalizedUsername = spec.username.toLowerCase();
      const [existingUser] = await systemDb
        .select({ id: systemUsers.id, username: systemUsers.username })
        .from(systemUsers)
        .where(eq(systemUsers.username, normalizedUsername));
      if (existingUser) return existingUser;

      const id = crypto.randomUUID();
      const passwordHash = await hashPassword(spec.password);
      await systemDb.insert(systemUsers).values({
        id,
        username: normalizedUsername,
        passwordHash,
        fullName: spec.fullName,
        isActive: true,
        createdAt: now,
      });
      return { id, username: normalizedUsername };
    }

    const secretary = await ensureUser(parsed.data.secretary);
    const headIds = {} as Record<InitialBitSlug, string>;
    for (const slug of initialBitSlugs) {
      const headSpec = parsed.data.heads[slug];
      if (!headSpec) {
        return jsonErr(`تعیین Head برای بیت ${slug} الزامی است.`, 400);
      }
      const u = await ensureUser(headSpec);
      headIds[slug] = u.id;
    }

    const associationId = await bootstrapAssociation({
      secretaryId: secretary.id,
      headIds,
      title: parsed.data.associationTitle,
    });

    const token = await createSystemSessionToken({
      userId: secretary.id,
      username: secretary.username,
    });
    await setSystemSessionCookie(token);

    return jsonOk({ associationId, secretaryId: secretary.id }, 201);
  } catch (err) {
    return handleRouteError(err, "خطا در راه‌اندازی اولیهٔ انجمن.");
  }
}
