import { redirect } from "next/navigation";
import { getAssociationRoot } from "@/lib/system-permissions";
import { SetupClient } from "./setup-client";

export const dynamic = "force-dynamic";

export default async function SetupPage() {
  const root = await getAssociationRoot().catch(() => null);
  if (root) {
    redirect("/login");
  }
  return <SetupClient />;
}
