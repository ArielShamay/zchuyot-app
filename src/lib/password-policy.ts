import { z } from "zod";

/** Single source of truth for the password policy (client forms, server hook, tests). Pure: safe in client bundles. */
export const PASSWORD_MIN = 6;

export const PASSWORD_HINT = "לפחות 6 תווים, עם אות גדולה ואות קטנה באנגלית.";

export const PASSWORD_ERRORS = {
  tooShort: "הסיסמה צריכה להיות באורך 6 תווים לפחות.",
  missingUpper: "הסיסמה צריכה לכלול לפחות אות גדולה אחת באנגלית (A-Z).",
  missingLower: "הסיסמה צריכה לכלול לפחות אות קטנה אחת באנגלית (a-z).",
} as const;

export type PasswordErrorKind = keyof typeof PASSWORD_ERRORS;

/** Returns the kind of the first violated rule, or null when the password is valid. */
export function passwordViolation(pw: string): PasswordErrorKind | null {
  if (pw.length < PASSWORD_MIN) return "tooShort";
  if (!/[A-Z]/.test(pw)) return "missingUpper";
  if (!/[a-z]/.test(pw)) return "missingLower";
  return null;
}

/** Returns a Hebrew, user-presentable error, or null when the password is valid. */
export function validatePassword(pw: string): string | null {
  const kind = passwordViolation(pw);
  return kind ? PASSWORD_ERRORS[kind] : null;
}

/** Zod schema enforcing the policy (reports the first violated rule). */
export const passwordSchema = z.string().superRefine((pw, ctx) => {
  const message = validatePassword(pw);
  if (message) ctx.addIssue({ code: "custom", message });
});
