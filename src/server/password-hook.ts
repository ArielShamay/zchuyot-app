import { APIError, createAuthMiddleware } from "better-auth/api";
import { PASSWORD_ERRORS, passwordViolation } from "@/lib/password-policy";

/** Endpoint path -> body field that carries the new password. */
const PASSWORD_FIELDS: Record<string, string> = {
  "/sign-up/email": "password",
  "/reset-password": "newPassword",
  "/email-otp/reset-password": "password",
  "/change-password": "newPassword",
  "/admin/create-user": "password",
  "/admin/set-user-password": "newPassword",
};

const CODES = {
  tooShort: "PASSWORD_TOO_SHORT",
  missingUpper: "PASSWORD_MISSING_UPPERCASE",
  missingLower: "PASSWORD_MISSING_LOWERCASE",
} as const;

/** Throws a 400 (Hebrew message + code) when a body password violates the policy. Pure, unit-testable. */
export function assertPasswordPolicy(path: string, body: unknown): void {
  const field = PASSWORD_FIELDS[path];
  if (!field || typeof body !== "object" || body === null) return;
  const pw = (body as Record<string, unknown>)[field];
  if (typeof pw !== "string") return; // wrong shape is handled by Better Auth's own validation
  const kind = passwordViolation(pw);
  if (!kind) return;
  throw new APIError("BAD_REQUEST", { message: PASSWORD_ERRORS[kind], code: CODES[kind] });
}

export const passwordPolicyHook = createAuthMiddleware(async (ctx) => {
  assertPasswordPolicy(ctx.path, ctx.body);
});
