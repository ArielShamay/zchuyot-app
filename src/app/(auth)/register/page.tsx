import { safeNext } from "@/lib/safe-next";
import { isGoogleAuthEnabled } from "@/server/google-auth";
import { RegisterForm } from "./register-form";

export const metadata = { title: "הרשמה" };
export const dynamic = "force-dynamic";

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  return <RegisterForm next={safeNext(next)} showGoogle={isGoogleAuthEnabled()} oauthError={error} />;
}
