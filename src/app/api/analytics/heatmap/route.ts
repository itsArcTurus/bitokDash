import { getCurrentSystemUser, jsonErr, jsonOk } from "@/lib/system-auth";
import { getDemoDashboardPayload } from "@/lib/legacy-demo-data";

export async function GET() {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);
  return jsonOk({ heatmap: getDemoDashboardPayload().heatmap });
}
