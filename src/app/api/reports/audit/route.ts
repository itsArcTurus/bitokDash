import { getCurrentSystemUser, jsonErr, jsonOk } from "@/lib/system-auth";

export async function GET() {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);
  const now = new Date().toISOString();
  return jsonOk({
    logs: [
      {
        id: "log-1",
        entityType: "task",
        entityId: "t-2",
        action: "task.completed",
        metadataJson: "{}",
        createdAt: now,
        actorName: "سارا محمدی",
      },
      {
        id: "log-2",
        entityType: "task",
        entityId: "t-1",
        action: "task.pause_requested",
        metadataJson: "{}",
        createdAt: now,
        actorName: "علی رضایی",
      },
    ],
  });
}
