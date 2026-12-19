import { getCurrentSystemUser, jsonErr, jsonOk } from "@/lib/system-auth";
import { formatJalali } from "@/lib/jalali";
import { DEMO_BITS, DEMO_TAGS } from "@/lib/legacy-demo-data";

export async function GET() {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);
  return jsonOk({
    termName: "نیم‌سال اول ۱۴۰۵",
    generatedAtJalali: formatJalali(new Date()),
    summary: {
      total: 50,
      completed: 34,
      open: 14,
      blocked: 2,
      overdue: 2,
    },
    bits: DEMO_BITS,
    events: DEMO_TAGS,
  });
}
