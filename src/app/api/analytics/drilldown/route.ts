import { getCurrentSystemUser, jsonErr, jsonOk } from "@/lib/system-auth";
import { makeLegacyHydratedTask } from "@/lib/legacy-demo-data";

export async function GET() {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);
  return jsonOk({
    tasks: [
      makeLegacyHydratedTask({
        id: "t-1",
        title: "طراحی و بازبینی بانک سوالات سطح متوسط و سخت",
      }),
      makeLegacyHydratedTask({
        id: "t-2",
        title: "راه‌اندازی سرور داوری DOMjudge و تست بار",
        status: "completed",
        assigneeId: "u-sara",
        assigneeName: "سارا محمدی",
      }),
    ],
  });
}
