// No "use client" on purpose: these components take an `onError` callback, so they are rendered only by client
// components (the login / register / verify forms). They become client code through those imports, and no function
// prop ever crosses the server -> client boundary.
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";

export const GOOGLE_ERROR_MESSAGE = "הכניסה עם Google לא הצליחה. אפשר לנסות שוב.";
export const GOOGLE_NOT_LINKED_MESSAGE = "כבר קיים חשבון עם המייל הזה שלא אומת. אפשר להיכנס עם מייל וסיסמה.";
/** "An account with this address exists but was not linked": Better Auth's own gate, or our account.create hook. */
const NOT_LINKED_CODES = new Set(["account_not_linked", "unable_to_link_account"]);

/** Hebrew message for the `?error=` Better Auth appends when the OAuth flow fails (null when there is none). */
export function googleErrorMessage(error: string | null | undefined): string | null {
  if (!error) return null;
  if (NOT_LINKED_CODES.has(error)) return GOOGLE_NOT_LINKED_MESSAGE;
  return GOOGLE_ERROR_MESSAGE;
}

/** Post-auth targets for the Google flow. New users get the same first screen as an email sign-up. */
export function googleRedirects(next: string, errorPage: "/login" | "/register") {
  return {
    callbackURL: next,
    newUserCallbackURL: next === "/" ? "/onboarding" : next,
    errorCallbackURL: next === "/" ? errorPage : `${errorPage}?next=${encodeURIComponent(next)}`,
  };
}

async function startGoogle(next: string, errorPage: "/login" | "/register"): Promise<boolean> {
  try {
    const res = await authClient.signIn.social({ provider: "google", ...googleRedirects(next, errorPage) });
    return !res.error;
  } catch {
    return false;
  }
}

/** Google's "G" mark. Its four brand colours are mandated by Google's branding rules (hence raw fills). */
function GoogleIcon() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" focusable="false" className="size-5">
      <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.6-.4-3.9z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z" />
    </svg>
  );
}

/**
 * Full-width pill "כניסה עם Google", by default followed by an "או" divider. Render only when Google is configured.
 * `primary`: filled (the main action, Google-only mode) instead of outline.
 */
export function GoogleSignIn({
  next = "/",
  errorPage,
  onError,
  divider = true,
  primary = false,
  label = "כניסה עם Google",
}: {
  next?: string;
  errorPage: "/login" | "/register";
  onError: (message: string) => void;
  divider?: boolean;
  primary?: boolean;
  label?: string;
}) {
  const [busy, setBusy] = useState(false);

  async function onClick() {
    setBusy(true);
    // On success the browser navigates to Google; keep the button disabled until then.
    if (!(await startGoogle(next, errorPage))) {
      setBusy(false);
      onError(GOOGLE_ERROR_MESSAGE);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <Button
        type="button"
        variant="outline"
        size={primary ? "lg" : "default"}
        className={primary ? "w-full border-2 border-primary text-base font-semibold" : "w-full"}
        onClick={onClick}
        disabled={busy}
        data-testid="google-sign-in"
      >
        <GoogleIcon />
        {label}
      </Button>
      {divider ? (
        <div className="relative text-center text-sm text-muted-foreground">
          <hr className="absolute inset-x-0 top-1/2 border-border" />
          <span className="relative bg-card px-3">או</span>
        </div>
      ) : null}
    </div>
  );
}

/** Small secondary "או להיכנס עם Google" link for /verify (people waiting for an email code). */
export function GoogleSignInHint({ next = "/", onError }: { next?: string; onError: (message: string) => void }) {
  const [busy, setBusy] = useState(false);

  async function onClick() {
    setBusy(true);
    if (!(await startGoogle(next, "/login"))) {
      setBusy(false);
      onError(GOOGLE_ERROR_MESSAGE);
    }
  }

  return (
    <Button type="button" variant="link" className="self-center" onClick={onClick} disabled={busy} data-testid="google-sign-in-hint">
      או להיכנס עם Google
    </Button>
  );
}
