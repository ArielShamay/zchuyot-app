import { redirect } from "next/navigation";
import { isGoogleOnly } from "@/server/auth-mode";
import { ResetForm } from "./reset-form";

export const metadata = { title: "סיסמה חדשה" };
export const dynamic = "force-dynamic";

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  // AUTH_GOOGLE_ONLY: there are no passwords to reset.
  if (isGoogleOnly()) redirect("/login");
  const { token } = await searchParams;
  return <ResetForm token={token ?? ""} />;
}
