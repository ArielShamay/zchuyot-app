import { PASSWORD_ERRORS } from "@/lib/password-policy";

const HE_ERRORS: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "המייל או הסיסמה לא תואמים. אפשר לנסות שוב.",
  INVALID_PASSWORD: "הסיסמה לא תואמת. אפשר לנסות שוב.",
  USER_ALREADY_EXISTS: "כבר קיים חשבון עם המייל הזה. אפשר להתחבר.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "כבר קיים חשבון עם המייל הזה. אפשר להתחבר.",
  PASSWORD_TOO_SHORT: PASSWORD_ERRORS.tooShort,
  PASSWORD_MISSING_UPPERCASE: PASSWORD_ERRORS.missingUpper,
  PASSWORD_MISSING_LOWERCASE: PASSWORD_ERRORS.missingLower,
  PASSWORD_TOO_LONG: "הסיסמה ארוכה מדי.",
  INVALID_EMAIL: "כתובת המייל לא נראית תקינה.",
  EMAIL_NOT_VERIFIED: "צריך לאמת את כתובת המייל. שלחנו לך קוד.",
  INVALID_OTP: "הקוד לא נכון. אפשר לבדוק ולנסות שוב.",
  OTP_EXPIRED: "פג תוקף הקוד. אפשר לבקש קוד חדש.",
  TOO_MANY_ATTEMPTS: "יותר מדי ניסיונות. אפשר לבקש קוד חדש.",
  INVALID_TOKEN: "הקישור כבר לא תקף. אפשר לבקש קישור חדש.",
  USER_NOT_FOUND: "לא מצאנו חשבון עם המייל הזה.",
  FAILED_TO_CREATE_USER: "לא הצלחנו ליצור את החשבון. אפשר לנסות שוב בעוד רגע.",
};

/** Shown when the server rate limit (HTTP 429) rejects a code request. */
export const RATE_LIMITED_OTP_MESSAGE = "אפשר לבקש קוד חדש בעוד דקה.";
/** Shown when the server rate limit (HTTP 429) rejects any other auth request. */
export const RATE_LIMITED_MESSAGE = "יותר מדי ניסיונות בזמן קצר. אפשר לנסות שוב בעוד דקה.";

/** Seconds the UI keeps "send a new code" disabled after a send, below the server limit (3 per minute). */
export const OTP_RESEND_COOLDOWN_SECONDS = 30;

/** Maps a Better Auth error to calm Hebrew copy. */
export function heAuthError(err: { code?: string; message?: string; status?: number } | null | undefined, ctx?: "otp"): string {
  if (!err) return "משהו השתבש. אפשר לנסות שוב.";
  if (err.status === 429 || err.code === "TOO_MANY_REQUESTS") return ctx === "otp" ? RATE_LIMITED_OTP_MESSAGE : RATE_LIMITED_MESSAGE;
  if (err.code && HE_ERRORS[err.code]) return HE_ERRORS[err.code];
  return "משהו השתבש. אפשר לנסות שוב.";
}
