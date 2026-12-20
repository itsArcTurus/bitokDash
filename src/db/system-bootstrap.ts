import { and, eq, inArray } from "drizzle-orm";
import { systemDb } from "./system-db";
import {
  circleMemberships,
  circles,
  systemTerms,
  systemUsers,
} from "./system-schema";

export const initialBitSlugs = [
  "bitmedia",
  "bitchallenge",
  "bitlearn",
  "bitroad",
  "bitalk",
  "zerobit",
] as const;
export type InitialBitSlug = (typeof initialBitSlugs)[number];

const bitMeta: Record<InitialBitSlug, { title: string; description: string }> = {
  bitmedia: {
    title: "BitMedia",
    description: "تولید محتوا، طراحی گرافیک، تیزر و پوشش رسانه‌ای رویدادها",
  },
  bitchallenge: {
    title: "BitChallenge",
    description: "طراحی مسابقات برنامه‌نویسی، الگوریتم و رویدادهای رقابتی",
  },
  bitlearn: {
    title: "BitLearn",
    description: "کارگاه‌های آموزشی، دوره‌های تخصصی و محتوای علمی",
  },
  bitroad: {
    title: "BitRoad",
    description: "نقشه راه یادگیری، بوت‌کمپ‌ها و منتورینگ ورود به صنعت",
  },
  bitalk: {
    title: "BiTalk",
    description: "نشست‌های تخصصی، ارائه‌ها و انتقال تجربه",
  },
  zerobit: {
    title: "ZeroBit",
    description: "زیرساخت فنی، وب‌سایت، سرورها و پروژه‌های نرم‌افزاری انجمن",
  },
};

export async function bootstrapAssociation(input: {
  secretaryId: string;
  headIds: Record<InitialBitSlug, string>;
  title?: string;
  termName?: string;
}) {
  const requiredIds = [
    ...new Set([input.secretaryId, ...Object.values(input.headIds)]),
  ];
  const activeUsers = await systemDb
    .select({ id: systemUsers.id })
    .from(systemUsers)
    .where(
      and(inArray(systemUsers.id, requiredIds), eq(systemUsers.isActive, true))
    );
  if (activeUsers.length !== requiredIds.length) {
    throw new Error("دبیر یا یکی از Headها در دیتابیس وجود ندارد.");
  }

  const now = new Date().toISOString();
  const associationId = crypto.randomUUID();
  const termTitle = input.termName?.trim() || "دوره جاری ۱۴۰۵";

  await systemDb.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: circles.id })
      .from(circles)
      .where(eq(circles.kind, "association"));
    if (existing) {
      throw new Error("دایرهٔ انجمن قبلاً ساخته شده است.");
    }

    const [existingTerm] = await tx
      .select({ id: systemTerms.id })
      .from(systemTerms)
      .where(eq(systemTerms.isActive, true));
    let activeTermId = existingTerm?.id ?? null;
    if (!activeTermId) {
      activeTermId = crypto.randomUUID();
      await tx.insert(systemTerms).values({
        id: activeTermId,
        name: termTitle,
        startDate: now,
        endDate: null,
        isActive: true,
      });
    }

    await tx.insert(circles).values({
      id: associationId,
      kind: "association",
      title: input.title?.trim() || "انجمن علمی مهندسی کامپیوتر",
      depth: 1,
      ownerId: input.secretaryId,
      termId: activeTermId,
      createdAt: now,
    });

    for (const memberId of requiredIds) {
      await tx.insert(circleMemberships).values({
        id: crypto.randomUUID(),
        circleId: associationId,
        userId: memberId,
        joinedAt: now,
      });
    }

    for (const slug of initialBitSlugs) {
      const circleId = crypto.randomUUID();
      const headId = input.headIds[slug];
      await tx.insert(circles).values({
        id: circleId,
        parentId: associationId,
        kind: "bit",
        title: bitMeta[slug].title,
        description: bitMeta[slug].description,
        slug,
        depth: 2,
        ownerId: headId,
        createdAt: now,
      });
      await tx.insert(circleMemberships).values({
        id: crypto.randomUUID(),
        circleId,
        userId: headId,
        joinedAt: now,
      });
    }
  });

  return associationId;
}
