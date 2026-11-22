"use client";

import { createAuthClient } from "better-auth/react";
import { adminClient, emailOTPClient } from "better-auth/client/plugins";
import { PASSWORD_ERRORS } from "@/lib/password-policy";
import { ac, platformRoles } from "@/lib/auth-access";

export const authClient = createAuthClient({
  plugins: [emailOTPClient(), adminClient({ ac, roles: platformRoles })],
});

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

/** Maps a Better Auth error to calm Hebrew copy. */
export function heAuthError(err: { code?: string; message?: string; status?: number } | null | undefined): string {
  if (!err) return "משהו השתבש. אפשר לנסות שוב.";
  if (err.status === 429) return "יותר מדי ניסיונות בזמן קצר. כדאי להמתין דקה ולנסות שוב.";
  if (err.code && HE_ERRORS[err.code]) return HE_ERRORS[err.code];
  return "משהו השתבש. אפשר לנסות שוב.";
}
