import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { AuthFrame } from "@/components/features/auth/auth-frame";
import { AcceptInvite } from "@/components/features/settings/accept-invite";
import { getSession } from "@/server/session";
import { isDemoModeEnabled } from "@/server/demo";

export const metadata = { title: "הזמנה להצטרפות" };
export const dynamic = "force-dynamic";

export default async function InvitePage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const raw = (await searchParams).token;
  const token = typeof raw === "string" ? raw : "";
  const valid = /^[0-9a-f]{64}$/.test(token);
  const session = valid ? await getSession() : null;
  const canRegister = !isDemoModeEnabled();

  return (
    <AuthFrame>
      <Card className="[--card-spacing:--spacing(6)]">
        <CardHeader>
          <CardTitle role="heading" aria-level={1} className="text-xl font-bold text-brand-ink">הוזמנת להצטרף כמלווה</CardTitle>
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
              {canRegister ? (
                <Button asChild size="lg" variant="outline">
                  <Link href={`/register?next=${encodeURIComponent(`/invite?token=${token}`)}`}>יצירת חשבון חדש</Link>
                </Button>
              ) : null}
              <p className="text-sm text-muted-foreground">אחרי שיצרת חשבון ואימתת את המייל, אפשר לחזור ללחוץ על הקישור מהמייל ולאשר.</p>
            </>
          )}
        </CardContent>
      </Card>
    </AuthFrame>
  );
}
