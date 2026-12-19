import { getCurrentSystemUser, jsonErr, jsonOk } from "@/lib/system-auth";
import { DEMO_EVENT_HEALTH, getDemoDashboardPayload, makeLegacyHydratedTask } from "@/lib/legacy-demo-data";

export async function GET() {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);
  return jsonOk({
    events: DEMO_EVENT_HEALTH,
    dashboard: getDemoDashboardPayload().events,
    tasks: [makeLegacyHydratedTask({ id: "t-1", title: "طراحی و بازبینی بانک سوالات" })],
  });
}
