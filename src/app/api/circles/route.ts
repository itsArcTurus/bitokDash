import { z } from "zod";
import {
  getCurrentSystemUser,
  handleRouteError,
  jsonErr,
  jsonOk,
} from "@/lib/system-auth";
import { getAssociationRoot } from "@/lib/system-permissions";
import { createCircle, getCircleTreeForUser } from "@/lib/system-structure";

const CreateCircleSchema = z.object({
  parentId: z.string().min(1),
  kind: z.enum(["bit", "event", "workgroup"]),
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().max(1000).optional().default(""),
  slug: z.string().trim().max(80).optional(),
  ownerId: z.string().min(1),
});

export async function GET() {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const [root, circlesList] = await Promise.all([
      getAssociationRoot(),
      getCircleTreeForUser(user.id),
    ]);
    return jsonOk({
      associationId: root?.id ?? null,
      circles: circlesList,
    });
  } catch (err) {
    return handleRouteError(err, "خطا در دریافت ساختار دایره‌ها.");
  }
}

export async function POST(req: Request) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  try {
    const body = await req.json().catch(() => null);
    const parsed = CreateCircleSchema.safeParse(body);
    if (!parsed.success) {
      return jsonErr("اطلاعات دایره معتبر نیست.", 400);
    }

    const id = await createCircle({
      actorId: user.id,
      parentId: parsed.data.parentId,
      kind: parsed.data.kind,
      title: parsed.data.title,
      description: parsed.data.description,
      slug: parsed.data.slug,
      ownerId: parsed.data.ownerId,
    });

    return jsonOk({ id }, 201);
  } catch (err) {
    return handleRouteError(err, "خطا در ایجاد Circle.");
  }
}
