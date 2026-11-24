"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/shared/field";
import { PASSWORD_HINT, passwordSchema } from "@/lib/password-policy";
import { authClient, heAuthError } from "@/lib/auth-client";
import { GoogleSignIn, googleErrorMessage } from "@/components/features/auth/google-sign-in";

const schema = z.object({
  name: z.string().trim().min(2, "איך לקרוא לך? לפחות 2 אותיות"),
  email: z.string().trim().email("כתובת המייל לא נראית תקינה"),
  password: passwordSchema,
});

export function RegisterForm({
  next = "/",
  showGoogle = false,
  googleOnly = false,
  oauthError,
}: {
  next?: string;
  showGoogle?: boolean;
  /** AUTH_GOOGLE_ONLY: no email form, the Google button creates the account. */
  googleOnly?: boolean;
  /** `?error=` Better Auth appends when the Google flow fails. */
  oauthError?: string;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(() => googleErrorMessage(oauthError));
  const [busy, setBusy] = useState(false);
  const form = useForm({ resolver: zodResolver(schema), defaultValues: { name: "", email: "", password: "" } });
  const errors = form.formState.errors;

  async function onSubmit(v: z.infer<typeof schema>) {
    setError(null);
    setBusy(true);
    const res = await authClient.signUp.email({ name: v.name, email: v.email, password: v.password });
    setBusy(false);
    if (res.error) {
      setError(heAuthError(res.error));
      return;
    }
    // In production the email must be verified first (no session token yet).
    if (!res.data?.token) {
      router.push(`/verify?email=${encodeURIComponent(v.email)}${next === "/" ? "" : `&next=${encodeURIComponent(next)}`}`);
      return;
    }
    router.replace(next === "/" ? "/onboarding" : next);
    router.refresh();
  }

  return (
    <Card className="[--card-spacing:--spacing(6)]">
      <CardHeader>
        <CardTitle role="heading" aria-level={1} className="text-2xl font-bold text-brand-ink">הרשמה</CardTitle>
        <CardDescription className="text-base">
          {googleOnly
            ? "נרשמים עם חשבון Google, בלי סיסמה חדשה. נפתח לך משק בית אישי."
            : "כמה פרטים ואפשר להתחיל. נפתח לך משק בית אישי."}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {error ? (
          <p role="alert" className="rounded-lg surface-attention-soft p-3 text-base font-medium text-attention-soft-foreground">
            {error}
          </p>
        ) : null}
        {showGoogle ? (
          <GoogleSignIn next={next} errorPage="/register" onError={setError} divider={!googleOnly} label="הרשמה עם Google" />
        ) : null}
        {googleOnly ? null : (
        <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
          <Field id="name" label="שם" error={errors.name?.message}>
            <Input id="name" autoComplete="name" aria-invalid={!!errors.name} {...form.register("name")} />
          </Field>
          <Field id="email" label="מייל" error={errors.email?.message}>
            <Input
              id="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              dir="ltr"
              className="text-start"
              aria-invalid={!!errors.email}
              {...form.register("email")}
            />
          </Field>
          <Field id="password" label="סיסמה" hint={PASSWORD_HINT} error={errors.password?.message}>
            <Input
              id="password"
              type="password"
              autoComplete="new-password"
              dir="ltr"
              className="text-start"
              aria-invalid={!!errors.password}
              aria-describedby="password-hint"
              {...form.register("password")}
            />
          </Field>
          <Button type="submit" size="lg" disabled={busy}>
            יצירת חשבון
          </Button>
        </form>
        )}
        <p className="text-center text-base">
          כבר יש לך חשבון?{" "}
          <Link href={next === "/" ? "/login" : `/login?next=${encodeURIComponent(next)}`} className="font-medium text-primary underline underline-offset-4">
            כניסה
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
