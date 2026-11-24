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

/**
 * Email-based Better Auth endpoints closed in Google-only mode, matched by PREFIX so that every current and future
 * endpoint of these families is covered (e.g. all of /email-otp/*, including request-password-reset / change-email).
 */
const EMAIL_AUTH_PREFIXES = [
  "/sign-up/email",
  "/sign-in/email", // also /sign-in/email-otp
  "/email-otp/",
  "/forget-password",
  "/request-password-reset",
  "/reset-password",
  "/send-verification-email",
  "/verify-email",
];

/** Plain prefix match: fails closed (anything that merely starts like an email endpoint is refused too). */
function isEmailAuthPath(path: string): boolean {
  return EMAIL_AUTH_PREFIXES.some((p) => path.startsWith(p));
}

/**
 * True when the request must be refused in Google-only mode. The demo address may still use /sign-in/email: its
 * password is derived from BETTER_AUTH_SECRET and known only to the server-side demo route.
 */
export function googleOnlyViolation(i: { path: string; body: unknown; googleOnly: boolean }): boolean {
  if (!i.googleOnly || !isEmailAuthPath(i.path)) return false;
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
