import { getCurrentSystemUser, jsonErr, jsonOk } from "@/lib/system-auth";
import { DEMO_BITS, makeLegacyHydratedTask } from "@/lib/legacy-demo-data";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);
  const { id } = await context.params;
  const bit = DEMO_BITS.find((b) => b.id === id || b.slug === id) ?? DEMO_BITS[0];
  return jsonOk({
    bit,
    tasks: [
      makeLegacyHydratedTask({
        id: "t-1",
        title: "طراحی و بازبینی بانک سوالات سطح متوسط و سخت",
        bitId: bit.id,
        bitName: bit.name,
        bitColor: bit.color,
      }),
    ],
  });
}
