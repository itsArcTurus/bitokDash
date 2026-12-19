import { getCurrentSystemUser, jsonErr, jsonOk } from "@/lib/system-auth";
import { DEMO_TAGS, makeLegacyHydratedTask } from "@/lib/legacy-demo-data";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);
  const { id } = await context.params;
  const tag = DEMO_TAGS.find((t) => t.id === id) ?? DEMO_TAGS[0];
  const tasks = [
    makeLegacyHydratedTask({ id: "t-1", title: "طراحی بانک سوالات" }),
    makeLegacyHydratedTask({ id: "t-3", title: "ترجمه صورت سوالات", status: "in_progress" }),
  ];
  return jsonOk({
    tag,
    tasks,
    edges: [{ fromTaskId: "t-1", toTaskId: "t-3" }],
    criticalPathIds: ["t-1", "t-3"],
  });
}
