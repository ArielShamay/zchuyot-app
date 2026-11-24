"use client";

import { Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { FormField } from "@/components/shared";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ActionResult } from "@/lib/action-result";
import { authClient } from "@/lib/auth-client";
import { getReauthMethodAction, sendReauthOtpAction } from "@/server/actions/data";
import { DELETE_CONFIRM_WORD } from "./constants";

export type DeleteInput = { confirm: string; password?: string; otp?: string };

type Props = {
  triggerLabel: string;
  title: string;
  description: string;
  onDelete: (input: DeleteInput) => Promise<ActionResult>;
};

/** Strong confirmation for permanent deletion: the user has to type "מחיקה". Red is used here (and only here). */
export function DeleteWithConfirm({ triggerLabel, title, description, onDelete }: Props) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [method, setMethod] = useState<"password" | "otp" | "google" | null>(null);
  /** Google-only mode: the current session is a fresh Google sign-in (counts as re-authentication). */
  const [fresh, setFresh] = useState(false);
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [reauthError, setReauthError] = useState<string | undefined>();
  const matches = text.trim() === DELETE_CONFIRM_WORD;

  // Re-authentication is required for permanent deletion: ask the server which credential applies.
  useEffect(() => {
    if (!open || method) return;
    let alive = true;
    getReauthMethodAction().then((r) => {
      if (!alive) return;
      if (r.ok) {
        setMethod(r.data.method);
        setFresh(!!r.data.fresh);
      }
      else setReauthError(r.error);
    });
    return () => {
      alive = false;
    };
  }, [open, method]);

  async function reauthWithGoogle() {
    setReauthError(undefined);
    setBusy(true);
    // Back to this same page after Google; the new session is fresh, so the delete is allowed for a few minutes.
    const res = await authClient.signIn.social({ provider: "google", callbackURL: window.location.pathname }).catch(() => null);
    if (!res || res.error) {
      setBusy(false);
      setReauthError("הכניסה עם Google לא הצליחה. אפשר לנסות שוב.");
    }
  }

  async function sendCode() {
    setReauthError(undefined);
    const r = await sendReauthOtpAction();
    if (r.ok) setOtpSent(true);
    else setReauthError(r.error);
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) {
          setText("");
          setError(undefined);
          setPassword("");
          setOtp("");
          setOtpSent(false);
          setReauthError(undefined);
        }
      }}
    >
      <AlertDialogTrigger asChild>
        <Button variant="destructive" className="w-fit" data-testid="delete-trigger">
          <Trash2 aria-hidden="true" />
          {triggerLabel}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <FormField label={`כדי לאשר, כתבו: ${DELETE_CONFIRM_WORD}`} error={error}>
          {(p) => <Input {...p} value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" className="h-12" data-testid="delete-confirm-input" />}
        </FormField>
        {method === "password" ? (
          <FormField label="הסיסמה הנוכחית שלך" error={reauthError}>
            {(p) => <Input {...p} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" dir="ltr" className="h-12 text-start" data-testid="delete-password-input" />}
          </FormField>
        ) : null}
        {method === "otp" ? (
          <div className="flex flex-col gap-3">
            <Button type="button" variant="outline" onClick={sendCode} data-testid="delete-send-code">
              {otpSent ? "שלחו לי קוד חדש" : "שלחו לי קוד"}
            </Button>
            {otpSent ? (
              <FormField label="הקוד בן 6 הספרות מהמייל" error={reauthError}>
                {(p) => <Input {...p} inputMode="numeric" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value)} autoComplete="one-time-code" dir="ltr" className="h-12 text-center tracking-[0.4em]" data-testid="delete-otp-input" />}
              </FormField>
            ) : reauthError ? (
              <p role="alert" className="text-sm font-medium text-attention">{reauthError}</p>
            ) : null}
          </div>
        ) : null}
        {method === "google" ? (
          fresh ? (
            <p className="text-sm text-muted-foreground" data-testid="delete-google-fresh">
              נכנסת עם Google ממש עכשיו, אז אפשר למחוק.
            </p>
          ) : (
            <div className="flex flex-col gap-3">
              <p className="text-sm text-muted-foreground">לאבטחה, לפני מחיקה צריך להיכנס שוב עם Google. אחרי הכניסה פותחים את החלון הזה מחדש.</p>
              <Button type="button" variant="outline" onClick={reauthWithGoogle} disabled={busy} data-testid="delete-google-reauth">
                כניסה מחדש עם Google
              </Button>
              {reauthError ? <p role="alert" className="text-sm font-medium text-attention">{reauthError}</p> : null}
            </div>
          )
        ) : null}
        {method === null && reauthError ? <p role="alert" className="text-sm font-medium text-attention">{reauthError}</p> : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>ביטול</AlertDialogCancel>
          <Button
            variant="destructive"
            disabled={!matches || busy || (method === "google" && !fresh)}
            data-testid="delete-confirm-button"
            onClick={async () => {
              setBusy(true);
              setError(undefined);
              try {
                const res = await onDelete({
                  confirm: text.trim(),
                  ...(method === "password" ? { password } : {}),
                  ...(method === "otp" ? { otp: otp.trim() } : {}),
                });
                if (!res.ok) setError(res.error);
                else setOpen(false);
              } finally {
                setBusy(false);
              }
            }}
          >
            מחיקה לצמיתות
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
