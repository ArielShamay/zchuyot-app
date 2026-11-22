import { and, eq } from "drizzle-orm";
import { db, schema } from "@/server/dal/_shared";

/** Pieces of the re-authentication check, injectable so the decision logic is unit-testable without Better Auth. */
export type ReauthDeps = {
  /** Hash of the user's credential (email + password) account, or null for passwordless users. */
  getPasswordHash: (userId: string) => Promise<string | null>;
  verifyPassword: (hash: string, password: string) => Promise<boolean>;
  /** Verifies a fresh e-mail one-time code sent to the user's address. */
  checkOtp: (email: string, otp: string) => Promise<boolean>;
};

export type ReauthInput = { password?: string | null; otp?: string | null };
export type ReauthResult = { ok: true } | { ok: false; reason: "password_required" | "otp_required" | "wrong_password" | "wrong_otp" };

/**
 * Users with a password must give the current password; passwordless users (e-mail code sign-in only) must give a
 * fresh e-mail one-time code. Protects destructive actions against a hijacked / left-open session.
 */
export async function checkReauth(deps: ReauthDeps, user: { id: string; email: string }, input: ReauthInput): Promise<ReauthResult> {
  const hash = await deps.getPasswordHash(user.id);
  if (hash) {
    if (!input.password) return { ok: false, reason: "password_required" };
    return (await deps.verifyPassword(hash, input.password)) ? { ok: true } : { ok: false, reason: "wrong_password" };
  }
  if (!input.otp) return { ok: false, reason: "otp_required" };
  return (await deps.checkOtp(user.email, input.otp.trim())) ? { ok: true } : { ok: false, reason: "wrong_otp" };
}

export async function hasPassword(userId: string): Promise<boolean> {
  return (await defaultDeps.getPasswordHash(userId)) !== null;
}

const defaultDeps: ReauthDeps = {
  async getPasswordHash(userId) {
    const rows = await db
      .select({ password: schema.account.password })
      .from(schema.account)
      .where(and(eq(schema.account.userId, userId), eq(schema.account.providerId, "credential")))
      .limit(1);
    return rows[0]?.password ?? null;
  },
  async verifyPassword(hash, password) {
    const { verifyPassword } = await import("better-auth/crypto");
    return verifyPassword({ hash, password });
  },
  async checkOtp(email, otp) {
    const { auth } = await import("@/server/auth");
    try {
      const r = await auth.api.checkVerificationOTP({ body: { email, type: "sign-in", otp } });
      return r.success === true;
    } catch {
      return false;
    }
  },
};

export const verifyReauth = (user: { id: string; email: string }, input: ReauthInput) => checkReauth(defaultDeps, user, input);

/** Sends the fresh sign-in code used for re-authentication of passwordless users. */
export async function sendReauthOtp(email: string): Promise<void> {
  const { auth } = await import("@/server/auth");
  await auth.api.sendVerificationOTP({ body: { email, type: "sign-in" } });
}
