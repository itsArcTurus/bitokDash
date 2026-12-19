import { getCurrentSystemUser, jsonErr, jsonOk } from "@/lib/system-auth";
import { DEMO_BITS } from "@/lib/legacy-demo-data";

export async function GET() {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);
  return jsonOk({ bits: DEMO_BITS });
}
