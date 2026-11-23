import { LoginForm } from "./login-form";
import { devAdminAllowed } from "@/server/dev-admin";
import { isGoogleAuthEnabled } from "@/server/google-auth";

export const metadata = { title: "כניסה" };
export const dynamic = "force-dynamic";

export default function LoginPage() {
  // Both conditions are re-checked server-side in /api/dev-admin.
  return <LoginForm showDevAdmin={devAdminAllowed()} showGoogle={isGoogleAuthEnabled()} />;
}
