import { LoginForm } from "./login-form";
import { devAdminAllowed } from "@/server/dev-admin";
import { isDemoModeEnabled } from "@/server/demo";
import { isGoogleAuthEnabled } from "@/server/google-auth";
import { isGoogleOnly } from "@/server/auth-mode";

export const metadata = { title: "כניסה" };
export const dynamic = "force-dynamic";

export default function LoginPage() {
  // Every flag is re-checked server-side (/api/dev-admin, /api/demo-login, the Better Auth before-hook).
  // DEMO_MODE: one-click demo login. AUTH_GOOGLE_ONLY: no email forms at all, Google (+ demo) only.
  return (
    <LoginForm
      showDevAdmin={devAdminAllowed()}
      demoMode={isDemoModeEnabled()}
      showGoogle={isGoogleAuthEnabled()}
      googleOnly={isGoogleOnly()}
    />
  );
}
