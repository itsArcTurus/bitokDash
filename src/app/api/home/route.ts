import { eq } from "drizzle-orm";
import { systemDb } from "@/db/system-db";
import { systemTerms } from "@/db/system-schema";
import { getCurrentSystemUser, handleRouteError, jsonErr, jsonOk } from "@/lib/system-auth";
import { getHome } from "@/lib/system-home";

export async function GET(req: Request) {
  try {
    const user = await getCurrentSystemUser();
    if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);
    const id = new URL(req.url).searchParams.get("termId");
    const [term] = await systemDb.select().from(systemTerms)
      .where(id ? eq(systemTerms.id, id) : eq(systemTerms.isActive, true));
    if (!term && id) return jsonErr("دوره یافت نشد.", 404);
    return jsonOk(await getHome(user.id, term ?? null));
  } catch (err) {
    return handleRouteError(err, "دریافت اطلاعات خانه ناموفق بود.");
  }
}
