"use client";

import { LogOut, Monitor } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";
import { FormField, notify, PageSection } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PASSWORD_HINT, validatePassword } from "@/lib/password-policy";
import { authClient, heAuthError } from "@/lib/auth-client";
import { clearDeviceData } from "@/lib/device-cleanup";
import { DeleteWithConfirm } from "./delete-with-confirm";
import { deleteAccountAction } from "@/server/actions/data";

type SessionRow = { id: string; token: string; userAgent?: string | null; ipAddress?: string | null; createdAt: Date | string; current: boolean };

function describeAgent(ua: string | null | undefined): string {
  if (!ua) return "מכשיר לא מזוהה";
  const browser = /edg\//i.test(ua) ? "Edge" : /chrome|crios/i.test(ua) ? "Chrome" : /firefox|fxios/i.test(ua) ? "Firefox" : /safari/i.test(ua) ? "Safari" : "דפדפן";
  const os = /android/i.test(ua) ? "Android" : /iphone|ipad|ios/i.test(ua) ? "iOS" : /windows/i.test(ua) ? "Windows" : /mac os/i.test(ua) ? "Mac" : /linux/i.test(ua) ? "Linux" : "";
  return os ? `${browser} ב־${os}` : browser;
}

function PasswordForm() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [pending, start] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(undefined);
    const invalid = validatePassword(next);
    if (invalid) return setError(invalid);
    start(async () => {
      const res = await authClient.changePassword({ currentPassword: current, newPassword: next, revokeOtherSessions: true });
      if (res.error) return setError(heAuthError(res.error));
      setCurrent("");
      setNext("");
      notify.saved("הסיסמה עודכנה, ומכשירים אחרים נותקו ✓");
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 rounded-[12px] bg-card p-4 ring-1 ring-border" aria-label="שינוי סיסמה">
      <FormField label="הסיסמה הנוכחית" required>
        {(p) => <Input {...p} type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} className="h-12" />}
      </FormField>
      <FormField label="סיסמה חדשה" description={PASSWORD_HINT} error={error} required>
        {(p) => <Input {...p} type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} className="h-12" />}
      </FormField>
      <Button type="submit" size="lg" className="w-fit" disabled={pending || !current || !next}>
        עדכון סיסמה
      </Button>
    </form>
  );
}

function Sessions() {
  const [rows, setRows] = useState<SessionRow[] | null>(null);
  const [pending, start] = useTransition();

  const fetchRows = useCallback(async (): Promise<SessionRow[]> => {
    const [list, me] = await Promise.all([authClient.listSessions(), authClient.getSession()]);
    const currentToken = me.data?.session.token;
    const data = (list.data ?? []) as Omit<SessionRow, "current">[];
    return data.map((s) => ({ ...s, current: s.token === currentToken }));
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetchRows()
      .catch(() => [] as SessionRow[])
      .then((r) => {
        if (!cancelled) setRows(r);
      });
    return () => {
      cancelled = true;
    };
  }, [fetchRows]);

  return (
    <div className="flex flex-col gap-3">
      {rows === null ? (
        <p role="status" className="text-base text-muted-foreground">
          טוען…
        </p>
      ) : (
        <ul className="divide-y overflow-hidden rounded-[12px] bg-card ring-1 ring-border" data-testid="session-list">
          {rows.map((s) => (
            <li key={s.id} className="flex items-center gap-3 p-4">
              <Monitor className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="text-base font-medium">
                  {describeAgent(s.userAgent)}
                  {s.current ? <span className="text-muted-foreground"> (המכשיר הזה)</span> : null}
                </p>
                <p className="text-sm text-muted-foreground">מחובר מאז {new Date(s.createdAt).toLocaleDateString("he-IL")}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
      {rows && rows.filter((r) => !r.current).length > 0 ? (
        <Button
          variant="outline"
          className="w-fit"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const res = await authClient.revokeOtherSessions();
              if (res.error) notify.error(heAuthError(res.error));
              else notify.saved("נותקו כל המכשירים האחרים ✓");
              setRows(await fetchRows().catch(() => []));
            })
          }
        >
          <LogOut aria-hidden="true" />
          ניתוק כל המכשירים האחרים
        </Button>
      ) : null}
    </div>
  );
}

export function SecurityPanel({
  email,
  canDeleteAccount,
  googleOnly = false,
}: {
  email: string;
  canDeleteAccount: boolean;
  /** AUTH_GOOGLE_ONLY: no passwords or e-mail codes; the account is protected by the Google account. */
  googleOnly?: boolean;
}) {
  const router = useRouter();
  return (
    <div className="flex flex-col">
      {googleOnly ? (
        <PageSection title="כניסה עם Google">
          <p className="rounded-[12px] bg-card p-4 text-base ring-1 ring-border">
            נכנסים לחשבון עם חשבון Google <bdi dir="ltr" className="font-medium">{email}</bdi>, בלי סיסמה נפרדת. כדי לשמור על החשבון, כדאי להפעיל אימות דו-שלבי בחשבון Google.
          </p>
        </PageSection>
      ) : (
        <>
          <PageSection title="שינוי סיסמה" description="אחרי השינוי נתנתק את שאר המכשירים, כדי לשמור על החשבון.">
            <PasswordForm />
          </PageSection>

          <PageSection title="כניסה בקוד במייל">
            <p className="rounded-[12px] bg-card p-4 text-base ring-1 ring-border">
              אפשר להיכנס גם בלי סיסמה: במסך הכניסה בוחרים ב״קוד במייל״ ומקבלים קוד אל <bdi dir="ltr" className="font-medium">{email}</bdi>. מי שיש לו גישה למייל שלכם יכול להיכנס, אז כדאי לשמור גם עליו.
            </p>
          </PageSection>
        </>
      )}

      <PageSection title="מכשירים מחוברים" description="המכשירים שבהם החשבון פתוח עכשיו.">
        <Sessions />
      </PageSection>

      {canDeleteAccount ? (
        <PageSection title="מחיקת חשבון" description="מוחקת את החשבון שלך. משק בית שאתם החבר היחיד בו יימחק איתו, כולל כל הקבלות והמסמכים.">
          <DeleteWithConfirm
            triggerLabel="מחיקת החשבון שלי"
            title="למחוק את החשבון לצמיתות?"
            description="אי אפשר לשחזר. מומלץ קודם לייצא את הנתונים שלך מהעמוד ״הנתונים שלי״."
            onDelete={async (input) => {
              const res = await deleteAccountAction(input);
              if (res.ok) {
                await clearDeviceData();
                await authClient.signOut().catch(() => undefined);
                router.replace("/login");
                router.refresh();
              }
              return res;
            }}
          />
        </PageSection>
      ) : null}
    </div>
  );
}
