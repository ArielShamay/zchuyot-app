import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { admin, emailOTP } from "better-auth/plugins";
import { and, asc, eq, gt, isNull, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { platformRoles, ac } from "@/lib/auth-access";
import { assertPasswordPolicy } from "@/server/password-hook";
import { demoGuard } from "@/server/demo-auth-hook";
import { isDemoModeEnabled } from "@/server/demo";
import { accountLinking, blockUnverifiedCredentialLink, buildSocialProviders } from "@/server/google-auth";
import { GOOGLE_ONLY_MESSAGE, googleOnlyViolation, isGoogleOnly } from "@/server/auth-mode";
import { sendAuthMail } from "@/server/email/auth-mail";
import { createPersonalHousehold } from "@/server/services/personal-household";
import { otpMail, resetPasswordMail } from "@/server/email/templates";

const isProd = process.env.NODE_ENV === "production";
const baseURL = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
/** DEMO_MODE=true: public registration closed (the demo account is created directly in the DB by src/server/demo-user.ts). */
const demoMode = isDemoModeEnabled();
/** AUTH_GOOGLE_ONLY=true (and Google configured): accounts are created and used only through Google. */
const googleOnly = isGoogleOnly();

export const auth = betterAuth({
  baseURL,
  secret: process.env.BETTER_AUTH_SECRET,
  trustedOrigins: [baseURL],
  database: drizzleAdapter(db, { provider: "pg", schema }),
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      // AUTH_GOOGLE_ONLY: email+password / email-code endpoints are closed (the demo route still signs in).
      if (googleOnlyViolation({ path: ctx.path, body: ctx.body, googleOnly: googleOnly })) {
        throw new APIError("FORBIDDEN", { message: GOOGLE_ONLY_MESSAGE, code: "GOOGLE_ONLY" });
      }
      await demoGuard(ctx);
      assertPasswordPolicy(ctx.path, ctx.body);
    }),
  },
  // OAuth errors that happen before the per-request errorCallbackURL is known land on /login?error=... too.
  onAPIError: { errorURL: "/login" },
  // "Sign in with Google": registered only when GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are both set.
  socialProviders: buildSocialProviders(),
  account: { accountLinking },
  emailAndPassword: {
    enabled: true,
    disableSignUp: demoMode,
    minPasswordLength: 6,
    maxPasswordLength: 128,
    // Verification is optional in dev, required in production.
    requireEmailVerification: isProd,
    sendResetPassword: async ({ user, url }) => {
      // Sent after the response via after()/waitUntil: same timing for every account, and not lost on serverless.
      sendAuthMail({ to: user.email, ...resetPasswordMail(url) }, { label: "reset-password" });
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 14,
    updateAge: 60 * 60 * 24,
    cookieCache: { enabled: true, maxAge: 60 },
  },
  // Client IP for rate limits: never the client-controlled X-Forwarded-For. On Vercel the platform header; self-hosted,
  // the reverse proxy's X-Real-IP (docker-compose binds the app to localhost behind it).
  advanced: {
    ipAddress: { ipAddressHeaders: process.env.VERCEL ? ["x-vercel-forwarded-for"] : ["x-real-ip"] },
  },
  rateLimit: {
    enabled: true,
    window: 60,
    max: 100,
    storage: "database",
    modelName: "rateLimit",
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/sign-up/email": { window: 60, max: 5 },
      "/email-otp/send-verification-otp": { window: 60, max: 3 },
      "/sign-in/email-otp": { window: 60, max: 5 },
      "/email-otp/verify-email": { window: 60, max: 5 },
      "/forget-password": { window: 60, max: 3 },
      "/forget-password/email-otp": { window: 60, max: 3 },
      "/reset-password": { window: 60, max: 5 },
    },
  },
  databaseHooks: {
    account: {
      create: {
        // Never attach a Google account to an unverified email+password user (pre-registration takeover guard).
        // Returning false makes Better Auth abort the link and redirect with ?error=unable_to_link_account.
        before: async (acc) => {
          const blocked = await blockUnverifiedCredentialLink(acc, {
            findUser: async (id) => {
              const rows = await db
                .select({ emailVerified: schema.user.emailVerified })
                .from(schema.user)
                .where(eq(schema.user.id, id))
                .limit(1);
              return rows[0] ?? null;
            },
            hasCredentialAccount: async (id) => {
              const rows = await db
                .select({ id: schema.account.id })
                .from(schema.account)
                .where(and(eq(schema.account.userId, id), eq(schema.account.providerId, "credential")))
                .limit(1);
              return rows.length > 0;
            },
          });
          return blocked ? false : undefined;
        },
      },
    },
    user: {
      create: {
        // First sign-up (any method: email, email OTP, Google) automatically creates a household owned by the user.
        // Always a brand-new EMPTY household (never demo data, never someone else's household).
        after: async (u) => {
          await createPersonalHousehold(u.id);
        },
      },
    },
  },
  plugins: [
    emailOTP({
      otpLength: 6,
      expiresIn: 600,
      sendVerificationOTP: async ({ email, otp, type }) => {
        // Sent after the response via after()/waitUntil: same timing and status for every account, not lost on serverless.
        sendAuthMail({ to: email, ...otpMail(otp, type) }, { label: `otp:${type}` });
      },
      sendVerificationOnSignUp: true,
      // OTP sign-in would otherwise create accounts for unknown e-mails.
      disableSignUp: demoMode,
      overrideDefaultEmailVerification: true,
    }),
    admin({ ac, roles: platformRoles, defaultRole: "user", adminRoles: ["admin"] }),
    nextCookies(), // must stay last
  ],
});

export type Session = typeof auth.$Infer.Session;

/** Resolve the household membership for a user (owner first, then oldest; deterministic). */
export async function getPrimaryMembership(userId: string) {
  const rows = await db
    .select()
    .from(schema.memberships)
    // Expired memberships (memberships.expires_at in the past) never grant access.
    .where(
      and(
        eq(schema.memberships.userId, userId),
        or(isNull(schema.memberships.expiresAt), gt(schema.memberships.expiresAt, new Date())),
      ),
    )
    // Deterministic: owned households first, then oldest membership, then id. (The invite flow discards a pristine
    // personal household, so an accepted invite leaves a single membership.)
    .orderBy(
      sql`case when ${schema.memberships.role} = 'owner' then 0 else 1 end`,
      asc(schema.memberships.createdAt),
      asc(schema.memberships.id),
    )
    .limit(1);
  return rows[0] ?? null;
}
