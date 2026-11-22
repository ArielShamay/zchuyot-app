import { redirect } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SignOutButton } from "@/components/shared/sign-out-button";
import { getPrimaryMembership } from "@/server/auth";
import { getSession } from "@/server/session";

export const metadata = { title: "אין משק בית מחובר" };
export const dynamic = "force-dynamic";

/** Valid session but no household membership (for example a helper who was removed). Lives outside the app shell. */
export default async function NoHouseholdPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (await getPrimaryMembership(session.user.id)) redirect("/");
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 px-4 py-10">
      <p className="text-center text-4xl font-bold text-primary">זכויות</p>
      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={1} className="text-xl">החשבון לא מחובר למשק בית</CardTitle>
          <CardDescription className="text-base">
            ייתכן שההרשאה שלך הוסרה. אפשר לבקש מהמזמין הזמנה חדשה, או להתנתק ולהיכנס עם חשבון אחר.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <SignOutButton className="min-h-12 w-full" />
          <Button asChild variant="outline" size="lg">
            <Link href="/login">חזרה לכניסה</Link>
          </Button>
        </CardContent>
      </Card>
    </main>
  );
}
