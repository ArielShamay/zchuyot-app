import { createHmac } from "node:crypto";

export const DEV_ADMIN_EMAIL = "admin@zchuyot.local";
export const DEV_ADMIN_NAME = "מנהל פיתוח";

/** Never in production, regardless of env. Single source of truth for the guard. */
export function devAdminAllowed(): boolean {
  return process.env.NODE_ENV !== "production" && process.env.DEV_ADMIN_LOGIN === "true";
}

/**
 * Password for the seeded admin is derived from BETTER_AUTH_SECRET: unknown to anyone,
 * only usable by the server-side dev-admin route.
 */
export function devAdminPassword(): string {
  const secret = process.env.BETTER_AUTH_SECRET ?? "";
  return "Aa1!" + createHmac("sha256", secret).update("dev-admin-password").digest("hex").slice(0, 40);
}
