import { LoginClient } from "./login-client";

export const dynamic = "force-dynamic";

export default function LoginPage() {
  const demoSwitcherEnabled = process.env.ENABLE_DEMO_SWITCHER === "true";
  return <LoginClient demoSwitcherEnabled={demoSwitcherEnabled} />;
}
