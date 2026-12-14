import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  associationMemberships,
  associations,
  bitMemberships,
  bits,
  inviteLinks,
  users,
} from "@/db/schema";
import {
  createSessionToken,
  getCurrentUser,
  hashPassword,
  setActiveAssociationCookie,
  setSessionCookie,
} from "@/lib/auth";
import { logAudit } from "@/lib/audit";

const RegisterInviteSchema = z.object({
  token: z.string().min(1),
  username: z.string().trim().min(3).max(32).optional(),
  password: z.string().min(6).optional(),
  fullName: z.string().trim().min(2).max(60).optional(),
  email: z.string().trim().optional(),
});

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const token = searchParams.get("token") || "";
  if (!token) {
    return NextResponse.json({ error: "توکن دعوت نامعتبر است." }, { status: 400 });
  }

  const [invite] = await db
    .select()
    .from(inviteLinks)
    .where(eq(inviteLinks.token, token));

  if (!invite || !invite.isActive) {
    return NextResponse.json(
      { error: "این لینک دعوت غیرفعال یا نامعتبر است." },
      { status: 404 }
    );
  }
  if (invite.expiresAt && new Date(invite.expiresAt) < new Date()) {
    return NextResponse.json({ error: "مهلت این لینک دعوت تمام شده است." }, { status: 410 });
  }
  if (invite.maxUses && invite.usedCount >= invite.maxUses) {
    return NextResponse.json({ error: "ظرفیت استفاده از این لینک تکمیل شده است." }, { status: 410 });
  }

  const [assoc] = await db
    .select({ id: associations.id, name: associations.name, description: associations.description })
    .from(associations)
    .where(eq(associations.id, invite.associationId));

  let bitName: string | null = null;
  if (invite.bitId) {
    const [bit] = await db
      .select({ name: bits.name })
      .from(bits)
      .where(eq(bits.id, invite.bitId));
    bitName = bit?.name ?? null;
  }

  const currentUser = await getCurrentUser();

  return NextResponse.json({
    invite: {
      label: invite.label,
      associationName: assoc?.name ?? "انجمن",
      associationDescription: assoc?.description ?? "",
      bitName,
      bitRole: invite.bitRole,
    },
    currentUser: currentUser
      ? { id: currentUser.id, fullName: currentUser.fullName, username: currentUser.username }
      : null,
  });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = RegisterInviteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "اطلاعات واردشده کامل یا معتبر نیست." },
        { status: 400 }
      );
    }

    const [invite] = await db
      .select()
      .from(inviteLinks)
      .where(eq(inviteLinks.token, parsed.data.token));

    if (!invite || !invite.isActive) {
      return NextResponse.json({ error: "لینک دعوت معتبر نیست." }, { status: 404 });
    }
    if (invite.expiresAt && new Date(invite.expiresAt) < new Date()) {
      return NextResponse.json({ error: "لینک دعوت منقضی شده است." }, { status: 410 });
    }
    if (invite.maxUses && invite.usedCount >= invite.maxUses) {
      return NextResponse.json({ error: "سقف استفاده از لینک پر شده است." }, { status: 410 });
    }

    let user = await getCurrentUser();
    const now = new Date().toISOString();

    if (!user) {
      if (!parsed.data.username || !parsed.data.password || !parsed.data.fullName) {
        return NextResponse.json(
          { error: "نام کامل، نام کاربری و رمز عبور برای ثبت‌نام الزامی است." },
          { status: 400 }
        );
      }

      const normalizedUsername = parsed.data.username.toLowerCase();
      const [existing] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.username, normalizedUsername));
      if (existing) {
        return NextResponse.json(
          { error: "این نام کاربری قبلاً انتخاب شده است." },
          { status: 409 }
        );
      }

      const userId = crypto.randomUUID();
      const palette = ["#254EDB", "#0D9488", "#7C3AED", "#DB2777", "#D97706", "#059669"];
      const avatarColor = palette[Math.floor(Math.random() * palette.length)];

      await db.insert(users).values({
        id: userId,
        username: normalizedUsername,
        passwordHash: await hashPassword(parsed.data.password),
        fullName: parsed.data.fullName,
        email: parsed.data.email || "",
        avatarColor,
        mustChangePassword: false,
        createdAt: now,
      });

      user = {
        id: userId,
        username: normalizedUsername,
        fullName: parsed.data.fullName,
        email: parsed.data.email || "",
        avatarColor,
        mustChangePassword: false,
      };
    }

    const [existingAssoc] = await db
      .select()
      .from(associationMemberships)
      .where(
        and(
          eq(associationMemberships.associationId, invite.associationId),
          eq(associationMemberships.userId, user.id)
        )
      );

    if (!existingAssoc) {
      await db.insert(associationMemberships).values({
        id: crypto.randomUUID(),
        associationId: invite.associationId,
        userId: user.id,
        role: "member",
        joinedAt: now,
      });
    }

    if (invite.bitId && invite.bitRole) {
      const [existingBit] = await db
        .select()
        .from(bitMemberships)
        .where(
          and(
            eq(bitMemberships.bitId, invite.bitId),
            eq(bitMemberships.userId, user.id)
          )
        );
      if (!existingBit) {
        await db.insert(bitMemberships).values({
          id: crypto.randomUUID(),
          bitId: invite.bitId,
          userId: user.id,
          role: invite.bitRole,
          joinedAt: now,
        });
      }
    }

    await db
      .update(inviteLinks)
      .set({ usedCount: invite.usedCount + 1 })
      .where(eq(inviteLinks.id, invite.id));

    await logAudit({
      associationId: invite.associationId,
      actorId: user.id,
      entityType: "invite",
      entityId: invite.id,
      action: "invite.redeemed",
      metadata: { username: user.username, bitId: invite.bitId, bitRole: invite.bitRole },
    });

    const jwt = await createSessionToken({ userId: user.id, username: user.username });
    await setSessionCookie(jwt);
    await setActiveAssociationCookie(invite.associationId);

    return NextResponse.json({ ok: true, user });
  } catch {
    return NextResponse.json({ error: "خطا در ثبت‌نام با لینک دعوت." }, { status: 500 });
  }
}
