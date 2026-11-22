import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { AcceptInvite } from "@/components/features/settings/accept-invite";
import { getSession } from "@/server/session";

export const metadata = { title: "הזמנה להצטרפות" };
export const dynamic = "force-dynamic";

export default async function InvitePage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const raw = (await searchParams).token;
  const token = typeof raw === "string" ? raw : "";
  const valid = /^[0-9a-f]{64}$/.test(token);
  const session = valid ? await getSession() : null;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 px-4 py-10">
      <div className="text-center">
        <p className="text-4xl font-bold text-primary">זכויות</p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">הוזמנת להצטרף כמלווה</CardTitle>
          <CardDescription className="text-base">
            מישהו הזמין אותך לעזור במעקב אחרי בקשות החזר ותשלומים. תראה רק את משק הבית שהוזמנת אליו, בהרשאה שהוא קבע.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {!valid ? (
            <p role="alert" className="text-base">
              הקישור להזמנה לא תקין או שנחתך בדרך. אפשר לבקש מהמזמין לשלוח הזמנה חדשה.
            </p>
          ) : session ? (
            <AcceptInvite token={token} email={session.user.email} />
          ) : (
            <>
              <p className="text-base">
                כדי לקבל את ההזמנה צריך להיכנס, או ליצור חשבון, <strong>עם אותה כתובת מייל שאליה נשלחה ההזמנה</strong>. ההזמנה קשורה לכתובת הזו מטעמי פרטיות.
              </p>
              <Button asChild size="lg">
                <Link href={`/login?next=${encodeURIComponent(`/invite?token=${token}`)}`}>כניסה לחשבון קיים</Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link href={`/register?next=${encodeURIComponent(`/invite?token=${token}`)}`}>יצירת חשבון חדש</Link>
              </Button>
              <p className="text-sm text-muted-foreground">אחרי שיצרת חשבון ואימתת את המייל, אפשר לחזור ללחוץ על הקישור מהמייל ולאשר.</p>
            </>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
