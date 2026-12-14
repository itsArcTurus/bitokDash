import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  associationMemberships,
  associations,
  bits,
  terms,
} from "@/db/schema";
import { getCurrentUser, setActiveAssociationCookie } from "@/lib/auth";
import { jsonErr, jsonOk } from "@/lib/api-helpers";

const CreateAssocSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(300).optional().default(""),
  initialTermName: z.string().trim().min(2).max(50).optional().default("دوره اول ۱۴۰۵"),
});

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  const list = await db
    .select({
      id: associations.id,
      slug: associations.slug,
      name: associations.name,
      description: associations.description,
      role: associationMemberships.role,
    })
    .from(associationMemberships)
    .innerJoin(
      associations,
      eq(associations.id, associationMemberships.associationId)
    )
    .where(eq(associationMemberships.userId, user.id));

  return jsonOk({ associations: list });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  const body = await req.json();
  const parsed = CreateAssocSchema.safeParse(body);
  if (!parsed.success) return jsonErr("نام انجمن معتبر نیست.", 400);

  const now = new Date().toISOString();
  const assocId = crypto.randomUUID();
  const slug = `assoc-${Date.now().toString(36)}`;

  await db.insert(associations).values({
    id: assocId,
    slug,
    name: parsed.data.name,
    description: parsed.data.description,
    createdAt: now,
  });

  await db.insert(associationMemberships).values({
    id: crypto.randomUUID(),
    associationId: assocId,
    userId: user.id,
    role: "secretary",
    joinedAt: now,
  });

  await db.insert(terms).values({
    id: crypto.randomUUID(),
    associationId: assocId,
    name: parsed.data.initialTermName,
    startDate: now,
    endDate: null,
    isActive: true,
    createdAt: now,
  });

  await db.insert(bits).values({
    id: crypto.randomUUID(),
    associationId: assocId,
    name: "عمومی انجمن",
    slug: "general",
    description: "امور ستادی و هماهنگی کل انجمن",
    color: "#254EDB",
    icon: "Building2",
    isArchived: false,
    createdAt: now,
  });

  await setActiveAssociationCookie(assocId);

  return jsonOk({ id: assocId, slug, name: parsed.data.name }, 201);
}
