import { eq } from "drizzle-orm";
import { systemDb } from "@/db/system-db";
import { systemTerms, systemAudit } from "@/db/system-schema";
import { getCurrentSystemUser, jsonOk, jsonErr } from "@/lib/system-auth";
import { getAssociationRoot } from "@/lib/system-permissions";
export async function POST(req: Request) {
  const user = await getCurrentSystemUser(),
    root = await getAssociationRoot();
  if (!user || root?.ownerId !== user.id)
    return jsonErr("فقط دبیر می‌تواند دوره را تغییر دهد.", 403);
  const body = await req.json().catch(() => null);
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  if (!name || name.length > 80) return jsonErr("نام دوره معتبر نیست.");
  const now = new Date().toISOString(),
    id = crypto.randomUUID();
  try {
    await systemDb.transaction(async (tx) => {
      await tx
        .update(systemTerms)
        .set({ isActive: false, endDate: now })
        .where(eq(systemTerms.isActive, true));
      await tx.insert(systemTerms).values({ id, name, startDate: now });
      await tx
        .insert(systemAudit)
        .values({
          id: crypto.randomUUID(),
          circleId: root.id,
          actorId: user.id,
          entityType: "term",
          entityId: id,
          action: "term.started",
          afterJson: JSON.stringify({ name }),
          createdAt: now,
        });
    });
    return jsonOk({ id }, 201);
  } catch {
    return jsonErr("ثبت دوره انجام نشد. نام دوره باید یکتا باشد.", 409);
  }
}
