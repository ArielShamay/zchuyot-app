import { isGoogleAuthEnabled } from "@/server/google-auth";
import { isDemoUser } from "@/server/demo";

/**
 * "Google only" sign-in (AUTH_GOOGLE_ONLY=true): accounts are created and used only through "Sign in with Google";
 * the public email+password / email-code / password-reset endpoints are refused. The shared demo account still signs
 * in through the server-side /api/demo-login route (it uses /sign-in/email with the demo address internally).
 *
 * Takes effect only while Google is configured (GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET), so a missing key never locks
 * everyone out. Pure (reads only the env object passed in).
 */
export function isGoogleOnly(raw: Record<string, string | undefined> = process.env): boolean {
  const v = raw.AUTH_GOOGLE_ONLY?.trim();
  return (v === "true" || v === "1") && isGoogleAuthEnabled(raw);
}

export const GOOGLE_ONLY_MESSAGE = "הכניסה וההרשמה כרגע רק עם חשבון Google.";

/** Email-based Better Auth endpoints that are closed in Google-only mode. */
const EMAIL_AUTH_PATHS = new Set([
  "/sign-up/email",
  "/sign-in/email",
  "/sign-in/email-otp",
  "/email-otp/send-verification-otp",
  "/email-otp/verify-email",
  "/email-otp/reset-password",
  "/email-otp/check-verification-otp",
  "/forget-password",
  "/forget-password/email-otp",
  "/request-password-reset",
  "/reset-password",
  "/send-verification-email",
  "/verify-email",
]);

/**
 * True when the request must be refused in Google-only mode. The demo address may still use /sign-in/email: its
 * password is derived from BETTER_AUTH_SECRET and known only to the server-side demo route.
 */
export function googleOnlyViolation(i: { path: string; body: unknown; googleOnly: boolean }): boolean {
  if (!i.googleOnly || !EMAIL_AUTH_PATHS.has(i.path)) return false;
  if (i.path === "/sign-in/email" && typeof i.body === "object" && i.body !== null) {
    const email = (i.body as Record<string, unknown>).email;
    if (typeof email === "string" && isDemoUser({ email })) return false;
  }
  return true;
}

/**
 * Helper invitations go out as a link the owner shares (WhatsApp etc.) instead of an e-mail in Google-only mode (no
 * e-mail service is needed at all). Otherwise the e-mail is tried, and the link is shown only if sending fails.
 */
export function isInviteLinkOnly(raw: Record<string, string | undefined> = process.env): boolean {
  return isGoogleOnly(raw);
}
