import { relayConfigured } from "../relay-client";
import { loadEnvConfig } from "@next/env";
import { decomposeGoalToTasks } from "./decomposer";

async function main() {
  loadEnvConfig(process.cwd(), false, { info() {}, error() {} });
  let configOverride;
  if (process.env.SYSTEM_DATABASE_URL) {
    const { getV2AiConfigOverride } = await import("./v2-context");
    configOverride = await getV2AiConfigOverride();
  }
  if (
    !configOverride &&
    !relayConfigured() &&
    !(process.env.GEMINI_API_KEY?.trim() || process.env.AI_API_KEY?.trim())
  ) {
    console.error("No provider key configured. Live check did not run.");
    process.exitCode = 1;
    return;
  }
  const result = await decomposeGoalToTasks({
    goal: "برگزاری کارگاه دو ساعته آموزش گیت",
    bitName: "BitRoad",
    configOverride,
  });
  if (result.source === "fallback" || !result.tasks.length) {
    throw new Error("No live response");
  }
  console.log(
    "Live response:",
    result.source,
    result.model,
    result.tasks.length,
    "tasks",
  );
}
main().catch(() => {
  console.error(
    "Live AI check failed. Check database access and provider configuration.",
  );
  process.exitCode = 1;
});
