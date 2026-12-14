import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { terms } from "@/db/schema";
import { requireAuthContext } from "./auth";
import { getUserPermissions } from "./permissions";

export function jsonOk<T>(data: T, status = 200) {
  return NextResponse.json(data, { status });
}

export function jsonErr(error: string, status = 400) {
  return NextResponse.json({ error }, { status });
}

export async function getAuthedContextWithPerms(requestedTermId?: string | null) {
  const ctx = await requireAuthContext();
  if (!ctx) return null;

  const permissions = await getUserPermissions(ctx.user.id, ctx.association.id);
  if (!permissions) return null;

  const assocTerms = await db
    .select()
    .from(terms)
    .where(eq(terms.associationId, ctx.association.id))
    .orderBy(desc(terms.isActive), desc(terms.createdAt));

  const activeTerm =
    (requestedTermId
      ? assocTerms.find((t) => t.id === requestedTermId)
      : undefined) ??
    assocTerms.find((t) => t.isActive) ??
    assocTerms[0] ??
    null;

  return {
    ...ctx,
    permissions,
    terms: assocTerms,
    activeTerm,
  };
}

export async function ensureActiveTermOrThrow(termId: string, associationId: string) {
  const [term] = await db
    .select()
    .from(terms)
    .where(and(eq(terms.id, termId), eq(terms.associationId, associationId)));
  if (!term) {
    return { ok: false as const, status: 404, error: "دوره انتخاب‌شده یافت نشد." };
  }
  if (!term.isActive) {
    return {
      ok: false as const,
      status: 403,
      error: "این دوره بسته شده و فقط خواندنی است.",
    };
  }
  return { ok: true as const, term };
}
