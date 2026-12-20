import { redirect } from "next/navigation";
import { getAssociationRoot } from "@/lib/system-permissions";
import { LoginClient } from "./login-client";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ invite?: string }>;
}) {
  const root = await getAssociationRoot().catch(() => null);
  if (!root) {
    redirect("/setup");
  }

  const { invite } = await searchParams;
  const inviteToken =
    invite && /^[a-zA-Z0-9_-]{43}$/.test(invite) ? invite : undefined;
  return <LoginClient inviteToken={inviteToken} />;
}
