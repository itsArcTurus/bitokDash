import { LoginClient } from "./login-client";

export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ invite?: string }> }) {
  const { invite } = await searchParams;
  const inviteToken = invite && /^[a-zA-Z0-9_-]{43}$/.test(invite) ? invite : undefined;
  const demoSwitcherEnabled = process.env.ENABLE_DEMO_SWITCHER === "true";
  return <LoginClient demoSwitcherEnabled={demoSwitcherEnabled} inviteToken={inviteToken} />;
}
