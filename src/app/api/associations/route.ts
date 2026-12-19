import { getCurrentSystemUser, jsonErr, jsonOk } from "@/lib/system-auth";

export async function GET() {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);
  return jsonOk({
    associations: [
      {
        id: "c-assoc",
        slug: "bitok",
        name: "انجمن علمی مهندسی کامپیوتر — بیتوک",
        description: "ساختار مرکزی هدایت ۶ بیت تخصصی انجمن علمی",
      },
    ],
  });
}
