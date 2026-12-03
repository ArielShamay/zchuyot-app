import { createHmac } from "node:crypto";

/**
 * Public demo mode (DEMO_MODE=true): public registration is closed and /login offers a one-click "כניסת דמו" into a
 * shared demo account (platform admin, but read-only in the admin screens). Pure helpers only (no DB, no Better Auth),
 * so they can be unit tested and imported anywhere on the server.
 */

export const DEMO_EMAIL = "demo@zchuyot.app";
export const DEMO_NAME = "משתמש דמו";
/** Fixed ids make lazy creation idempotent under concurrent clicks (insert ... on conflict do nothing). */
export const DEMO_USER_ID = "demo-user-zchuyot";
export const DEMO_ACCOUNT_ID = "demo-account-zchuyot";
export const DEMO_HOUSEHOLD_ID = "00000000-0000-4000-8000-00000000de30";
/** Household name while it is not seeded yet; seeding renames it (see seedDemoHousehold). */
export const DEMO_HOUSEHOLD_PENDING_NAME = "משק בית דמו (בהכנה)";

export const DEMO_ADMIN_READ_ONLY = "בחשבון הדמו אפשר לצפות בלבד במסכי הניהול.";
export const DEMO_ACCOUNT_LOCKED = "בחשבון הדמו אי אפשר לשנות את פרטי החשבון. כל השאר פתוח לניסיון.";
export const DEMO_FEATURE_LOCKED = "הפעולה הזו לא זמינה בחשבון הדמו.";
export const REGISTRATION_CLOSED = "ההרשמה סגורה כרגע. אפשר להיכנס לדמו.";

/** Demo login rate limit: per IP, plus a global cap across all IPs. */
export const DEMO_LOGIN_LIMIT = { window: 60, max: 10 } as const;
export const DEMO_LOGIN_GLOBAL_LIMIT = { window: 60, max: 120 } as const;

/** Read from process.env directly (not the validated env proxy) so it is cheap and safe in every runtime. */
export function isDemoModeEnabled(): boolean {
  const v = process.env.DEMO_MODE;
  return v === "true" || v === "1";
}

/** Strong password derived from BETTER_AUTH_SECRET: unknown to anyone, only usable by the server-side demo route. */
export function demoPassword(): string {
  const secret = process.env.BETTER_AUTH_SECRET ?? "";
  return "Aa1!" + createHmac("sha256", secret).update("demo-account-password").digest("hex").slice(0, 48);
}

export function isDemoUser(u: { id?: string | null; email?: string | null } | null | undefined): boolean {
  if (!u) return false;
  return u.id === DEMO_USER_ID || (typeof u.email === "string" && u.email.trim().toLowerCase() === DEMO_EMAIL);
}

// ------------------------------------------------------------------ masking (admin views seen by the demo user)

/** "avi@gmail.com" -> "a***@gmail.com". Anything that is not an e-mail becomes "***". */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at < 1 || at === email.length - 1) return "***";
  return `${email.slice(0, 1)}***${email.slice(at)}`;
}

/** "אבי כהן" -> "א. כ." (initials only; at most three words). */
export function maskName(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean).slice(0, 3);
  if (words.length === 0) return "***";
  return words.map((w) => `${Array.from(w)[0]}.`).join(" ");
}

// ------------------------------------------------------------------ Better Auth endpoint policy (pure)

/** Endpoints the demo session may never call: account details, other sessions, and the whole admin plugin API. */
const DEMO_SESSION_BLOCKED = new Set([
  "/update-user",
  "/change-email",
  "/change-password",
  "/set-password",
  "/delete-user",
  "/list-sessions",
  "/revoke-session",
  "/revoke-sessions",
  "/revoke-other-sessions",
  "/link-social",
  "/unlink-account",
]);

/** Endpoints that act on the e-mail in the body (mails, OTPs, resets): never for the demo address. */
const EMAIL_BODY_PATHS = new Set([
  "/sign-up/email",
  "/forget-password",
  "/request-password-reset",
  "/forget-password/email-otp",
  "/email-otp/send-verification-otp",
  "/email-otp/reset-password",
  "/email-otp/verify-email",
  "/sign-in/email-otp",
  "/send-verification-email",
]);

const SIGN_UP_PATHS = new Set(["/sign-up/email"]);

/** True when the endpoint must be refused for a demo session (the hook then loads the session to check). */
export function isDemoSessionBlockedPath(path: string): boolean {
  return DEMO_SESSION_BLOCKED.has(path) || path.startsWith("/admin/") || path.includes("change-email");
}

export type DemoAuthViolation = { code: "SIGN_UP_DISABLED" | "DEMO_ACCOUNT_LOCKED" | "DEMO_ADMIN_READ_ONLY"; message: string };

/**
 * Decides whether a Better Auth request must be refused. `actorIsDemo` = the request carries the demo user's session
 * (only resolved for paths where isDemoSessionBlockedPath is true).
 */
export function demoAuthViolation(i: { path: string; body: unknown; demoMode: boolean; actorIsDemo?: boolean }): DemoAuthViolation | null {
  if (i.demoMode && SIGN_UP_PATHS.has(i.path)) return { code: "SIGN_UP_DISABLED", message: REGISTRATION_CLOSED };
  if (EMAIL_BODY_PATHS.has(i.path) && typeof i.body === "object" && i.body !== null) {
    const email = (i.body as Record<string, unknown>).email;
    if (typeof email === "string" && isDemoUser({ email })) return { code: "DEMO_ACCOUNT_LOCKED", message: DEMO_ACCOUNT_LOCKED };
  }
  if (i.actorIsDemo && isDemoSessionBlockedPath(i.path)) {
    return i.path.startsWith("/admin/") ? { code: "DEMO_ADMIN_READ_ONLY", message: DEMO_ADMIN_READ_ONLY } : { code: "DEMO_ACCOUNT_LOCKED", message: DEMO_ACCOUNT_LOCKED };
  }
  return null;
}

/**
 * Client IP for rate limiting. Only headers the platform overwrites are trusted; x-forwarded-for is never read
 * (a client can set it). On Vercel: x-vercel-forwarded-for only. Elsewhere: x-real-ip only when TRUST_PROXY=true
 * (a reverse proxy we control sets it); otherwise one shared key, so the per-IP limit degrades to a global one.
 */
export function clientIp(h: Headers, env: Record<string, string | undefined> = process.env): string {
  const first = (v: string | null) => v?.split(",")[0]?.trim() || null;
  if (env.VERCEL) return first(h.get("x-vercel-forwarded-for")) ?? "shared";
  if (env.TRUST_PROXY === "true") return first(h.get("x-real-ip")) ?? "shared";
  return "shared";
}
