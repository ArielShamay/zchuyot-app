import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { safeNext } from "@/lib/safe-next";
import { isDemoModeEnabled, REGISTRATION_CLOSED } from "@/server/demo";
import { isGoogleAuthEnabled } from "@/server/google-auth";
import { isGoogleOnly } from "@/server/auth-mode";
import { RegisterForm } from "./register-form";
import { redirect } from "next/navigation";
import { getSession } from "@/server/session";

export const metadata = { title: "הרשמה" };
export const dynamic = "force-dynamic";

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  if (await getSession()) redirect(safeNext(next));
  const googleOnly = isGoogleOnly();
  // DEMO_MODE without Google-only: public registration is closed (also refused server-side by Better Auth).
  if (isDemoModeEnabled() && !googleOnly) {
    return (
      <Card className="[--card-spacing:--spacing(6)]">
        <CardHeader>
          <CardTitle role="heading" aria-level={1} className="text-2xl font-bold text-brand-ink">הרשמה</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <p className="text-base" role="status">{REGISTRATION_CLOSED}</p>
          <Button asChild size="lg" className="w-full">
            <Link href="/login">לכניסת הדמו</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }
  return <RegisterForm next={safeNext(next)} showGoogle={isGoogleAuthEnabled()} googleOnly={googleOnly} oauthError={error} />;
}
