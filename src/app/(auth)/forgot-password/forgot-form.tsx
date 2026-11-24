"use client";

import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/shared/field";
import { authClient, heAuthError } from "@/lib/auth-client";

const schema = z.object({ email: z.string().trim().email("כתובת המייל לא נראית תקינה") });

export function ForgotForm() {
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const form = useForm({ resolver: zodResolver(schema), defaultValues: { email: "" } });

  async function onSubmit(v: z.infer<typeof schema>) {
    setError(null);
    setBusy(true);
    const res = await authClient.requestPasswordReset({ email: v.email, redirectTo: "/reset-password" });
    setBusy(false);
    if (res.error) {
      setError(heAuthError(res.error));
      return;
    }
    setSent(true);
  }

  return (
    <Card className="[--card-spacing:--spacing(6)]">
      <CardHeader>
        <CardTitle role="heading" aria-level={1} className="text-2xl font-bold text-brand-ink">שכחתי סיסמה</CardTitle>
        <CardDescription className="text-base">נשלח למייל קישור לבחירת סיסמה חדשה.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {sent ? (
          <p role="status" className="rounded-lg bg-secondary p-3 text-base text-secondary-foreground">
            אם קיים חשבון עם המייל הזה, שלחנו אליו קישור. כדאי לבדוק גם בתיקיית הספאם.
          </p>
        ) : (
          <>
            {error ? (
              <p role="alert" className="rounded-lg surface-attention-soft p-3 text-base font-medium text-attention-soft-foreground">
                {error}
              </p>
            ) : null}
            <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
              <Field id="email" label="מייל" error={form.formState.errors.email?.message}>
                <Input
                  id="email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  dir="ltr"
                  className="text-start"
                  aria-invalid={!!form.formState.errors.email}
                  {...form.register("email")}
                />
              </Field>
              <Button type="submit" size="lg" disabled={busy}>
                שלחו לי קישור
              </Button>
            </form>
          </>
        )}
        <Link href="/login" className="min-h-12 content-center text-center text-base text-primary underline-offset-4 hover:underline">
          חזרה לכניסה
        </Link>
      </CardContent>
    </Card>
  );
}
