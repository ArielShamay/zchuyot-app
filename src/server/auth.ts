import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { createAuthMiddleware } from "better-auth/api";
import { admin, emailOTP } from "better-auth/plugins";
import { asc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { platformRoles, ac } from "@/lib/auth-access";
import { assertPasswordPolicy } from "@/server/password-hook";
import { demoGuard } from "@/server/demo-auth-hook";
import { isDemoModeEnabled } from "@/server/demo";
import { sendAuthMail } from "@/server/email/auth-mail";
import { otpMail, resetPasswordMail } from "@/server/email/templates";

const isProd = process.env.NODE_ENV === "production";
const baseURL = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
/** DEMO_MODE=true: public registration closed (the demo account is created directly in the DB by src/server/demo-user.ts). */
const demoMode = isDemoModeEnabled();

export const auth = betterAuth({
  baseURL,
  secret: process.env.BETTER_AUTH_SECRET,
  trustedOrigins: [baseURL],
  database: drizzleAdapter(db, { provider: "pg", schema }),
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      await demoGuard(ctx);
      assertPasswordPolicy(ctx.path, ctx.body);
    }),
  },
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
    user: {
      create: {
        // First sign-up (any method) automatically creates a household owned by the user.
        after: async (u) => {
          const [h] = await db
            .insert(schema.households)
            .values({ name: "משק הבית שלי" })
            .returning({ id: schema.households.id });
          await db
            .insert(schema.memberships)
            .values({ householdId: h.id, userId: u.id, role: "owner" });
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
    .where(eq(schema.memberships.userId, userId))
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
