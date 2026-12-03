"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { Mail, PlayCircle, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/shared/field";
import { safeNext } from "@/lib/safe-next";
import { authClient, heAuthError } from "@/lib/auth-client";
import { GoogleSignIn, googleErrorMessage } from "@/components/features/auth/google-sign-in";

const passwordSchema = z.object({
  email: z.string().trim().email("כתובת המייל לא נראית תקינה"),
  password: z.string().min(1, "צריך להזין סיסמה"),
});
const emailSchema = z.object({ email: z.string().trim().email("כתובת המייל לא נראית תקינה") });
const otpSchema = z.object({
  email: z.string().trim().email("כתובת המייל לא נראית תקינה"),
  otp: z.string().trim().regex(/^\d{6}$/, "הקוד הוא 6 ספרות"),
});

type Mode = "password" | "otp-email" | "otp-code";

export function LoginForm({
  showDevAdmin,
  demoMode = false,
  showGoogle = false,
  googleOnly = false,
}: {
  showDevAdmin: boolean;
  demoMode?: boolean;
  showGoogle?: boolean;
  /** AUTH_GOOGLE_ONLY: Google (and the demo button) only, no email forms. */
  googleOnly?: boolean;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const [mode, setMode] = useState<Mode>("password");
  // Better Auth returns here with ?error=... when the Google flow fails.
  const [error, setError] = useState<string | null>(() => googleErrorMessage(params.get("error")));
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Demo mode: the personal (email) login is revealed by a small link under the demo button.
  // Google-only mode has no personal email login at all.
  const [showPersonal, setShowPersonal] = useState(!demoMode && !googleOnly);

  const pw = useForm({ resolver: zodResolver(passwordSchema), defaultValues: { email: "", password: "" } });
  const otpEmail = useForm({ resolver: zodResolver(emailSchema), defaultValues: { email: "" } });
  const otp = useForm({ resolver: zodResolver(otpSchema), defaultValues: { email: "", otp: "" } });

  function done() {
    router.replace(next);
    router.refresh();
  }

  async function onPassword(v: z.infer<typeof passwordSchema>) {
    setError(null);
    setBusy(true);
    const res = await authClient.signIn.email({ email: v.email, password: v.password });
    setBusy(false);
    if (res.error) {
      if (res.error.code === "EMAIL_NOT_VERIFIED") {
        router.push(`/verify?email=${encodeURIComponent(v.email)}${next === "/" ? "" : `&next=${encodeURIComponent(next)}`}`);
        return;
      }
      setError(heAuthError(res.error));
      return;
    }
    done();
  }

  async function onSendOtp(v: z.infer<typeof emailSchema>) {
    setError(null);
    setBusy(true);
    const res = await authClient.emailOtp.sendVerificationOtp({ email: v.email, type: "sign-in" });
    setBusy(false);
    if (res.error) {
      setError(heAuthError(res.error, "otp"));
      return;
    }
    otp.setValue("email", v.email);
    setInfo("שלחנו קוד בן 6 ספרות למייל. הוא תקף ל-10 דקות.");
    setMode("otp-code");
  }

  async function onVerifyOtp(v: z.infer<typeof otpSchema>) {
    setError(null);
    setBusy(true);
    const res = await authClient.signIn.emailOtp({ email: v.email, otp: v.otp });
    setBusy(false);
    if (res.error) {
      setError(heAuthError(res.error));
      return;
    }
    done();
  }

  async function onDemo() {
    setError(null);
    setBusy(true);
    try {
      const r = await fetch("/api/demo-login", { method: "POST" });
      if (!r.ok) {
        const body = (await r.json().catch(() => null)) as { message?: string } | null;
        setError(body?.message ?? "כניסת הדמו לא זמינה כרגע. אפשר לנסות שוב בעוד רגע.");
        return;
      }
      done();
    } catch {
      setError("כניסת הדמו לא זמינה כרגע. אפשר לנסות שוב בעוד רגע.");
    } finally {
      setBusy(false);
    }
  }

  async function onDevAdmin() {
    setError(null);
    setBusy(true);
    try {
      const r = await fetch("/api/dev-admin", { method: "POST" });
      if (!r.ok) throw new Error("failed");
      done();
    } catch {
      setError("כניסת המנהל לא זמינה כרגע.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="[--card-spacing:--spacing(6)]">
      <CardHeader>
        <CardTitle role="heading" aria-level={1} className="text-2xl font-bold text-brand-ink">כניסה</CardTitle>
        <CardDescription className="text-base">
          {googleOnly
            ? demoMode
              ? "נכנסים עם חשבון Google, או מנסים את הדמו עם נתונים לדוגמה."
              : "נכנסים עם חשבון Google, בלי סיסמה."
            : demoMode && !showPersonal
            ? "אפשר להיכנס לחשבון דמו עם נתונים לדוגמה, בלי מייל וסיסמה."
            : mode === "password"
              ? "ברוכים השבים. אפשר להיכנס עם מייל וסיסמה."
              : "נכניס אותך עם קוד חד-פעמי שנשלח למייל."}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {error ? (
          <p role="alert" className="rounded-lg surface-attention-soft p-3 text-base font-medium text-attention-soft-foreground">
            {error}
          </p>
        ) : null}
        {info && mode === "otp-code" ? (
          <p role="status" className="rounded-lg bg-secondary p-3 text-base text-secondary-foreground">
            {info}
          </p>
        ) : null}

        {googleOnly ? (
          <GoogleSignIn next={next} errorPage="/login" onError={setError} divider={demoMode} primary />
        ) : null}

        {demoMode ? (
          <div className="flex flex-col gap-3">
            <Button type="button" size="lg" className="w-full" onClick={onDemo} disabled={busy} data-testid="demo-login">
              <PlayCircle aria-hidden="true" />
              כניסת דמו
            </Button>
            <p className="text-center text-sm text-muted-foreground">הדמו משותף לכל המבקרים: לא להזין פרטים אמיתיים. הנתונים מתאפסים פעם ביום.</p>
            {googleOnly ? null : !showPersonal ? (
              <button
                type="button"
                className="mx-auto min-h-12 text-base text-primary underline-offset-4 hover:underline"
                onClick={() => setShowPersonal(true)}
                aria-expanded={false}
              >
                כניסה עם חשבון אישי
              </button>
            ) : (
              <div className="relative text-center text-sm text-muted-foreground">
                <hr className="absolute inset-x-0 top-1/2 border-border" />
                <span className="relative bg-card px-3">כניסה עם חשבון אישי</span>
              </div>
            )}
          </div>
        ) : null}

        {showGoogle && !googleOnly && showPersonal && mode !== "otp-code" ? (
          <GoogleSignIn next={next} errorPage="/login" onError={setError} />
        ) : null}

        {showPersonal && mode === "password" ? (
          <form onSubmit={pw.handleSubmit(onPassword)} className="flex flex-col gap-4" noValidate>
            <Field id="email" label="מייל" error={pw.formState.errors.email?.message}>
              <Input
                id="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                dir="ltr"
                className="text-start"
                aria-invalid={!!pw.formState.errors.email}
                aria-describedby={pw.formState.errors.email ? "email-error" : undefined}
                {...pw.register("email")}
              />
            </Field>
            <Field id="password" label="סיסמה" error={pw.formState.errors.password?.message}>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                dir="ltr"
                className="text-start"
                aria-invalid={!!pw.formState.errors.password}
                aria-describedby={pw.formState.errors.password ? "password-error" : undefined}
                {...pw.register("password")}
              />
            </Field>
            <Button type="submit" size="lg" disabled={busy}>
              כניסה
            </Button>
            <Link href="/forgot-password" className="min-h-12 content-center text-center text-base text-primary underline-offset-4 hover:underline">
              שכחתי סיסמה
            </Link>
            <div className="relative text-center text-sm text-muted-foreground">
              <hr className="absolute inset-x-0 top-1/2 border-border" />
              <span className="relative bg-card px-3">או</span>
            </div>
            <Button type="button" variant="outline" size="lg" onClick={() => setMode("otp-email")}>
              <Mail aria-hidden="true" />
              שלחו לי קוד חד-פעמי למייל
            </Button>
          </form>
        ) : null}

        {showPersonal && mode === "otp-email" ? (
          <form onSubmit={otpEmail.handleSubmit(onSendOtp)} className="flex flex-col gap-4" noValidate>
            <Field id="otp-email" label="מייל" error={otpEmail.formState.errors.email?.message}>
              <Input
                id="otp-email"
                type="email"
                inputMode="email"
                autoComplete="email"
                dir="ltr"
                className="text-start"
                aria-invalid={!!otpEmail.formState.errors.email}
                {...otpEmail.register("email")}
              />
            </Field>
            <Button type="submit" size="lg" disabled={busy}>
              שלחו לי קוד
            </Button>
            <Button type="button" variant="ghost" onClick={() => setMode("password")}>
              חזרה לכניסה עם סיסמה
            </Button>
          </form>
        ) : null}

        {showPersonal && mode === "otp-code" ? (
          <form onSubmit={otp.handleSubmit(onVerifyOtp)} className="flex flex-col gap-4" noValidate>
            <Field id="otp-code" label="קוד מהמייל" error={otp.formState.errors.otp?.message}>
              <Input
                id="otp-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                dir="ltr"
                className="text-center text-xl tracking-[0.5em]"
                aria-invalid={!!otp.formState.errors.otp}
                {...otp.register("otp")}
              />
            </Field>
            <Button type="submit" size="lg" disabled={busy}>
              כניסה
            </Button>
            <Button type="button" variant="ghost" onClick={() => setMode("otp-email")}>
              שליחת קוד חדש
            </Button>
          </form>
        ) : null}

        {googleOnly ? (
          <p className="text-center text-sm text-muted-foreground">אין לך חשבון? הכניסה הראשונה עם Google פותחת חשבון חדש.</p>
        ) : demoMode ? null : (
        <p className="text-center text-base">
          עדיין אין לך חשבון?{" "}
          <Link href={next === "/" ? "/register" : `/register?next=${encodeURIComponent(next)}`} className="font-medium text-primary underline underline-offset-4">
            הרשמה
          </Link>
        </p>
        )}

        {showDevAdmin ? (
          <div className="rounded-lg border-2 border-dashed border-attention/60 surface-attention-soft p-3">
            <p className="mb-2 flex items-center gap-2 text-sm font-medium text-attention-soft-foreground">
              <TriangleAlert className="size-4 shrink-0" aria-hidden="true" />
              זמני, לפיתוח בלבד. לא קיים בסביבת ייצור.
            </p>
            <Button type="button" variant="outline" className="w-full" onClick={onDevAdmin} disabled={busy}>
              כניסת מנהל (סביבת פיתוח)
            </Button>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
