import { APIError, getSessionFromCtx } from "better-auth/api";
import { demoAuthViolation, isDemoModeEnabled, isDemoSessionBlockedPath, isDemoUser } from "@/server/demo";

type HookCtx = Parameters<typeof getSessionFromCtx>[0] & { path: string; body?: unknown };

/**
 * Better Auth "before" hook (runs for HTTP calls and for server-side auth.api calls alike):
 * - DEMO_MODE: /sign-up/email is refused (registration closed);
 * - the demo address can never be used for sign-up, OTP or password-reset mails;
 * - a demo session can never call the admin plugin endpoints, change its e-mail/password, delete itself, or list/revoke
 *   sessions (shared account: those would show or kick out other visitors).
 */
export async function demoGuard(ctx: HookCtx): Promise<void> {
  const base = demoAuthViolation({ path: ctx.path, body: ctx.body, demoMode: isDemoModeEnabled() });
  if (base) throw new APIError(base.code === "SIGN_UP_DISABLED" ? "BAD_REQUEST" : "FORBIDDEN", { message: base.message, code: base.code });
  if (!isDemoSessionBlockedPath(ctx.path)) return;
  const session = await getSessionFromCtx(ctx).catch(() => null);
  if (!session || !isDemoUser(session.user)) return;
  const v = demoAuthViolation({ path: ctx.path, body: ctx.body, demoMode: isDemoModeEnabled(), actorIsDemo: true });
  if (v) throw new APIError("FORBIDDEN", { message: v.message, code: v.code });
}
