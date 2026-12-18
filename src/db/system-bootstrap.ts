import { and, eq, inArray } from "drizzle-orm";
import { systemDb } from "./system-db";
import { circleMemberships, circles, systemUsers } from "./system-schema";

export const initialBitSlugs = ["bitmedia", "bitchallenge", "bitlearn", "bitroad", "bitalk", "zerobit"] as const;
export type InitialBitSlug = (typeof initialBitSlugs)[number];
const bitTitles: Record<InitialBitSlug, string> = {
  bitmedia: "BitMedia",
  bitchallenge: "BitChallenge",
  bitlearn: "BitLearn",
  bitroad: "BitRoad",
  bitalk: "BiTalk",
  zerobit: "ZeroBit",
};

export async function bootstrapAssociation(input: {
  secretaryId: string;
  headIds: Record<InitialBitSlug, string>;
  title?: string;
}) {
  const [existing] = await systemDb.select({ id: circles.id }).from(circles).where(eq(circles.kind, "association"));
  if (existing) throw new Error("دایرهٔ انجمن قبلاً ساخته شده است.");
  const requiredIds = [...new Set([input.secretaryId, ...Object.values(input.headIds)])];
  const activeUsers = await systemDb.select({ id: systemUsers.id }).from(systemUsers).where(and(inArray(systemUsers.id, requiredIds), eq(systemUsers.isActive, true)));
  if (activeUsers.length !== requiredIds.length) throw new Error("دبیر یا یکی از Headها در دیتابیس وجود ندارد.");
  const now = new Date().toISOString();
  const associationId = crypto.randomUUID();
  await systemDb.transaction(async (tx) => {
    await tx.insert(circles).values({ id: associationId, kind: "association", title: input.title?.trim() || "انجمن علمی مهندسی کامپیوتر", depth: 1, ownerId: input.secretaryId, createdAt: now });
    await tx.insert(circleMemberships).values({ id: crypto.randomUUID(), circleId: associationId, userId: input.secretaryId, joinedAt: now });
    for (const slug of initialBitSlugs) {
      const circleId = crypto.randomUUID();
      await tx.insert(circles).values({ id: circleId, parentId: associationId, kind: "bit", title: bitTitles[slug], slug, depth: 2, ownerId: input.headIds[slug], createdAt: now });
      await tx.insert(circleMemberships).values({ id: crypto.randomUUID(), circleId, userId: input.headIds[slug], joinedAt: now });
    }
  });
  return associationId;
}
