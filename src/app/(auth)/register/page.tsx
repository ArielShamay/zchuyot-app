import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { safeNext } from "@/lib/safe-next";
import { isDemoModeEnabled, REGISTRATION_CLOSED } from "@/server/demo";
import { RegisterForm } from "./register-form";

export const metadata = { title: "הרשמה" };
export const dynamic = "force-dynamic";

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  // DEMO_MODE: public registration is closed (also refused server-side by Better Auth).
  if (isDemoModeEnabled()) {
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
  const { next } = await searchParams;
  return <RegisterForm next={safeNext(next)} />;
}
