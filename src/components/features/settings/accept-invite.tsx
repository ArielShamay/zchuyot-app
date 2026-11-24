"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { acceptInvitationAction } from "@/server/actions/helpers";

export function AcceptInvite({ token, email }: { token: string; email: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-4">
      <p className="text-base">
        מחובר/ת בתור <bdi dir="ltr" className="font-semibold">{email}</bdi>. ההצטרפות אפשרית רק אם ההזמנה נשלחה לכתובת הזו.
      </p>
      {error ? (
        <p role="alert" className="rounded-lg surface-attention-soft p-3 text-base text-attention-soft-foreground">
          {error}
        </p>
      ) : null}
      <Button
        size="lg"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setError(null);
            const res = await acceptInvitationAction(token);
            if (res.ok) {
              router.replace("/");
              router.refresh();
            } else setError(res.error);
          })
        }
      >
        קבלת ההזמנה
      </Button>
      <p className="text-sm text-muted-foreground">אפשר לצאת ממשק הבית בכל רגע דרך ההגדרות.</p>
    </div>
  );
}
