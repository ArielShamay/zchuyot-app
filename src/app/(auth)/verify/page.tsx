import { redirect } from "next/navigation";
import { isGoogleOnly } from "@/server/auth-mode";
import { safeNext } from "@/lib/safe-next";
import { isGoogleAuthEnabled } from "@/server/google-auth";
import { VerifyForm } from "./verify-form";

export const metadata = { title: "אימות מייל" };
export const dynamic = "force-dynamic";

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ email?: string; next?: string }> }) {
  // AUTH_GOOGLE_ONLY: Google already verified the address; email codes are closed.
  if (isGoogleOnly()) redirect("/login");
  const { email, next } = await searchParams;
  return <VerifyForm initialEmail={email ?? ""} next={safeNext(next)} showGoogle={isGoogleAuthEnabled()} />;
}
