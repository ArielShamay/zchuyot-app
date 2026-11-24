import { redirect } from "next/navigation";
import { isGoogleOnly } from "@/server/auth-mode";
import { ForgotForm } from "./forgot-form";

export const metadata = { title: "שכחתי סיסמה" };

export const dynamic = "force-dynamic";

export default function ForgotPasswordPage() {
  // AUTH_GOOGLE_ONLY: there are no passwords to reset.
  if (isGoogleOnly()) redirect("/login");
  return <ForgotForm />;
}
