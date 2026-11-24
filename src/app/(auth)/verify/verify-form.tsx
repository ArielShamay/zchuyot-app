"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/shared/field";
import { authClient, heAuthError } from "@/lib/auth-client";
import { OTP_RESEND_COOLDOWN_SECONDS } from "@/lib/auth-errors";
import { GoogleSignInHint } from "@/components/features/auth/google-sign-in";

const schema = z.object({
  email: z.string().trim().email("כתובת המייל לא נראית תקינה"),
  otp: z.string().trim().regex(/^\d{6}$/, "הקוד הוא 6 ספרות"),
});

export function VerifyForm({
  initialEmail,
  next = "/",
  showGoogle = false,
}: {
  initialEmail: string;
  next?: string;
  showGoogle?: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const form = useForm({ resolver: zodResolver(schema), defaultValues: { email: initialEmail, otp: "" } });
  const errors = form.formState.errors;

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  async function onSubmit(v: z.infer<typeof schema>) {
    setError(null);
    setBusy(true);
    const res = await authClient.emailOtp.verifyEmail({ email: v.email, otp: v.otp });
    setBusy(false);
    if (res.error) {
      setError(heAuthError(res.error));
      return;
    }
    toast.success("המייל אומת. אפשר להיכנס.");
    router.replace(next === "/" ? "/login" : `/login?next=${encodeURIComponent(next)}`);
  }

  async function resend() {
    const email = form.getValues("email");
    if (!z.string().email().safeParse(email).success) {
      form.setError("email", { message: "כתובת המייל לא נראית תקינה" });
      return;
    }
    setError(null);
    const res = await authClient.emailOtp.sendVerificationOtp({ email, type: "email-verification" });
    if (res.error) {
      setError(heAuthError(res.error, "otp"));
      if (res.error.status === 429) setCooldown(60);
    } else {
      toast.success("שלחנו קוד חדש למייל.");
      setCooldown(OTP_RESEND_COOLDOWN_SECONDS);
    }
  }

  return (
    <Card className="[--card-spacing:--spacing(6)]">
      <CardHeader>
        <CardTitle role="heading" aria-level={1} className="text-2xl font-bold text-brand-ink">אימות כתובת מייל</CardTitle>
        <CardDescription className="text-base">הזינו את הקוד בן 6 הספרות ששלחנו אליכם.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {error ? (
          <p role="alert" className="rounded-lg surface-attention-soft p-3 text-base font-medium text-attention-soft-foreground">
            {error}
          </p>
        ) : null}
        <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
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
          <Field id="otp" label="קוד" error={errors.otp?.message}>
            <Input
              id="otp"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              dir="ltr"
              className="text-center text-xl tracking-[0.5em]"
              aria-invalid={!!errors.otp}
              {...form.register("otp")}
            />
          </Field>
          <Button type="submit" size="lg" disabled={busy}>
            אימות
          </Button>
          <Button type="button" variant="ghost" onClick={resend} disabled={cooldown > 0}>
            {cooldown > 0 ? `שליחת קוד חדש (${cooldown})` : "שליחת קוד חדש"}
          </Button>
        </form>
        {showGoogle ? <GoogleSignInHint next={next} onError={setError} /> : null}
      </CardContent>
    </Card>
  );
}
