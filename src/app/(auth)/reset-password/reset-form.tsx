"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/shared/field";
import { PASSWORD_HINT, passwordSchema } from "@/lib/password-policy";
import { authClient, heAuthError } from "@/lib/auth-client";

const schema = z.object({ password: passwordSchema });

export function ResetForm({ token }: { token: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const form = useForm({ resolver: zodResolver(schema), defaultValues: { password: "" } });

  if (!token) {
    return (
      <Card className="[--card-spacing:--spacing(6)]">
        <CardHeader>
          <CardTitle role="heading" aria-level={1} className="text-2xl font-bold text-brand-ink">הקישור לא תקין</CardTitle>
          <CardDescription className="text-base">אפשר לבקש קישור חדש לאיפוס הסיסמה.</CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild size="lg" className="w-full">
            <Link href="/forgot-password">בקשת קישור חדש</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  async function onSubmit(v: z.infer<typeof schema>) {
    setError(null);
    setBusy(true);
    const res = await authClient.resetPassword({ newPassword: v.password, token });
    setBusy(false);
    if (res.error) {
      setError(heAuthError(res.error));
      return;
    }
    toast.success("הסיסמה עודכנה. אפשר להיכנס.");
    router.replace("/login");
  }

  return (
    <Card className="[--card-spacing:--spacing(6)]">
      <CardHeader>
        <CardTitle role="heading" aria-level={1} className="text-2xl font-bold text-brand-ink">בחירת סיסמה חדשה</CardTitle>
        <CardDescription className="text-base">{PASSWORD_HINT}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {error ? (
          <p role="alert" className="rounded-lg surface-attention-soft p-3 text-base font-medium text-attention-soft-foreground">
            {error}
          </p>
        ) : null}
        <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
          <Field id="password" label="סיסמה חדשה" error={form.formState.errors.password?.message}>
            <Input
              id="password"
              type="password"
              autoComplete="new-password"
              dir="ltr"
              className="text-start"
              aria-invalid={!!form.formState.errors.password}
              {...form.register("password")}
            />
          </Field>
          <Button type="submit" size="lg" disabled={busy}>
            שמירת הסיסמה
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
