import { systemDb } from "@/db/system-db";
import { systemUsers } from "@/db/system-schema";
import { getCurrentSystemUser, jsonErr, jsonOk } from "@/lib/system-auth";

export async function GET() {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);
  const rows = await systemDb.select().from(systemUsers);
  return jsonOk({
    members: rows.map((u, idx) => ({
      id: u.id,
      username: u.username,
      fullName: u.fullName,
      avatarColor: ["#254EDB", "#0D9488", "#D97706", "#4F46E5", "#64748B", "#EC4899"][idx % 6],
      associationRole: u.username === "mahdi" ? "secretary" : u.username === "sara" ? "core_member" : "member",
      joinedAt: u.createdAt,
      bitRoles: [],
    })),
  });
}
