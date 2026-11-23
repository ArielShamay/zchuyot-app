import { LoginForm } from "./login-form";
import { devAdminAllowed } from "@/server/dev-admin";
import { isDemoModeEnabled } from "@/server/demo";

export const metadata = { title: "כניסה" };
export const dynamic = "force-dynamic";

export default function LoginPage() {
  // Both conditions are re-checked server-side in /api/dev-admin.
  // DEMO_MODE: one-click demo login first, personal login behind a link, no registration (re-checked in /api/demo-login).
  return <LoginForm showDevAdmin={devAdminAllowed()} demoMode={isDemoModeEnabled()} />;
}
