import { z } from "zod";
import { routeAiCommand } from "@/lib/ai/command-router";
import type { AiCommandResponse } from "@/lib/ai/types";
import {
  buildV2CommandContext,
  getV2AiConfigOverride,
} from "@/lib/ai/v2-context";
import { getCurrentSystemUser, jsonErr, jsonOk } from "@/lib/system-auth";

export type { AiCommandResponse };

const CommandSchema = z.object({
  query: z.string().trim().min(2).max(1000),
});

export async function POST(req: Request) {
  const user = await getCurrentSystemUser();
  if (!user) return jsonErr("احراز هویت نشده‌اید.", 401);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonErr("بدنهٔ درخواست نامعتبر است.", 400);
  }

  const parsed = CommandSchema.safeParse(body);
  if (!parsed.success) return jsonErr("دستور واردشده معتبر نیست.", 400);

  const [cmdCtx, configOverride] = await Promise.all([
    buildV2CommandContext(user.id),
    getV2AiConfigOverride(),
  ]);

  if ((cmdCtx as { canUseAi?: boolean }).canUseAi === false) {
    return jsonErr(
      "دستیار فرمان هوشمند فقط در محدوده مسئولیت دبیر، هد بیت، کوردینیتور و منتور فعال است.",
      403
    );
  }

  const response = await routeAiCommand({
    query: parsed.data.query,
    bits: cmdCtx.bits,
    members: cmdCtx.members,
    tags: cmdCtx.tags,
    configOverride,
  });

  return jsonOk(response);
}
