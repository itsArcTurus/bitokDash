import { alignDemo } from "./align-demo";
import { systemClient } from "./system-db";

async function release() {
  if (process.env.VERCEL_ENV !== "production" ||
      process.env.VERCEL_PROJECT_PRODUCTION_URL !== "bitokssdash.vercel.app" ||
      process.env.VERCEL_GIT_REPO_SLUG?.toLowerCase() !== "bitokdash" ||
      process.env.VERCEL_GIT_COMMIT_REF !== "main" ||
      process.env.ENABLE_DEMO_SWITCHER !== "true") return;
  await alignDemo();
  console.log("Demo role alignment verified.");
  systemClient.close();
}

release().catch(() => {
  console.error("Demo role alignment could not be verified.");
  process.exitCode = 1;
});
