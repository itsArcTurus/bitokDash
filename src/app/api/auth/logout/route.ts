import { clearSystemSessionCookie, jsonOk } from "@/lib/system-auth";

export async function POST() {
  await clearSystemSessionCookie();
  return jsonOk({ ok: true });
}
