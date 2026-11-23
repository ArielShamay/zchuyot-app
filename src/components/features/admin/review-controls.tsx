"use client";

import { useAdminReadOnly } from "./read-only";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { ConfirmDialog } from "@/components/shared/dialogs";
import { notify } from "@/components/shared/toast";
import { Button } from "@/components/ui/button";
import { setStatusAction, setVerifiedAction } from "@/server/actions/admin";

export function ReviewControls({ code, verified, status, canVerify }: { code: string; verified: boolean; status: "draft" | "published" | "archived"; canVerify: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const readOnly = useAdminReadOnly();

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, okMsg: string) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) notify.error(res.error);
      else {
        notify.saved(okMsg);
        router.refresh();
      }
    });

  return (
    <div className="flex flex-wrap gap-2">
      {verified ? (
        <Button variant="outline" disabled={readOnly || pending} onClick={() => run(() => setVerifiedAction(code, false), "האימות בוטל.")}>
          ביטול אימות
        </Button>
      ) : (
        <ConfirmDialog
          title="לסמן כמאומת?"
          description="סימון כמאומת אומר שבדקת את כל הפרטים והסכומים מול המקור הרשמי. השם והזמן יישמרו ביומן."
          confirmLabel="סימון כמאומת"
          onConfirm={() => run(() => setVerifiedAction(code, true), "סומן כמאומת.")}
          trigger={<Button disabled={readOnly || pending || !canVerify}>סימון כמאומת</Button>}
        />
      )}
      {status !== "published" ? (
        <ConfirmDialog
          title="לפרסם את הזכות?"
          description="הזכות תופיע למשתמשים באפליקציה."
          confirmLabel="פרסום"
          onConfirm={() => run(() => setStatusAction(code, "published"), "הזכות פורסמה.")}
          trigger={<Button variant="secondary" disabled={readOnly || pending}>פרסום</Button>}
        />
      ) : null}
      {status !== "archived" ? (
        <ConfirmDialog
          title="להעביר לארכיון?"
          description="הזכות תוסתר מהמשתמשים. אפשר להחזיר אותה לפרסום בכל רגע."
          confirmLabel="העברה לארכיון"
          onConfirm={() => run(() => setStatusAction(code, "archived"), "הזכות הועברה לארכיון.")}
          trigger={<Button variant="outline" disabled={readOnly || pending}>העברה לארכיון</Button>}
        />
      ) : null}
      {status === "published" ? (
        <Button variant="outline" disabled={readOnly || pending} onClick={() => run(() => setStatusAction(code, "draft"), "הזכות הוחזרה לטיוטה.")}>
          החזרה לטיוטה
        </Button>
      ) : null}
    </div>
  );
}
