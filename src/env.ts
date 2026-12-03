import { z } from "zod";

/**
 * Server-side env validation. Import `env` from "@/env" in server code only.
 * Values are parsed lazily on first access so `next build` works without secrets.
 */
const bool = z
  .enum(["true", "false", "1", "0", ""])
  .optional()
  .transform((v) => v === "true" || v === "1");

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().url().optional().or(z.literal("").transform(() => undefined)),
  PGLITE_DIR: z.string().default("./data/pglite"),
  BETTER_AUTH_SECRET: z.string().min(32, "BETTER_AUTH_SECRET must be at least 32 characters"),
  BETTER_AUTH_URL: z.string().url().default("http://localhost:3000"),
  DEV_ADMIN_LOGIN: bool,
  /** Public demo: registration closed, one-click "כניסת דמו" on /login (read-only admin), daily demo reset. Default false. */
  DEMO_MODE: bool,
  /** "Sign in with Google" (optional). Enabled only when both are set. See docs/operations.md. */
  GOOGLE_CLIENT_ID: z.string().optional().or(z.literal("").transform(() => undefined)),
  GOOGLE_CLIENT_SECRET: z.string().optional().or(z.literal("").transform(() => undefined)),
  /** true = sign-up and sign-in only through Google (needs both GOOGLE_* vars; the demo login keeps working). */
  AUTH_GOOGLE_ONLY: bool,
  FILE_ENCRYPTION_KEY: z
    .string()
    .regex(/^[0-9a-fA-F]{64}$/, "FILE_ENCRYPTION_KEY must be 64 hex chars (32 bytes)")
    .optional()
    .or(z.literal("").transform(() => undefined)),
  /** File storage backend. Unset: "blob" when BLOB_READ_WRITE_TOKEN is set, else "local" (dev/test only; production must choose). */
  STORAGE_DRIVER: z.enum(["local", "blob"]).optional().or(z.literal("").transform(() => undefined)),
  /** Vercel Blob read-write token (set automatically when a Blob store is connected to the Vercel project). */
  BLOB_READ_WRITE_TOKEN: z.string().optional().or(z.literal("").transform(() => undefined)),
  ANTHROPIC_API_KEY: z.string().optional(),
  /** Contact address shown on /privacy and /terms (optional). */
  CONTACT_EMAIL: z.string().email().optional().or(z.literal("").transform(() => undefined)),
  ANTHROPIC_MODEL: z.string().default("claude-haiku-5-5"),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().default(587),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_FROM: z.string().default("פסטרמה <no-reply@zchuyot.local>"),
  CRON_SECRET: z.string().min(24, "CRON_SECRET must be at least 24 characters").optional().or(z.literal("").transform(() => undefined)),
  DISABLE_SCHEDULER: bool,
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().default("mailto:admin@zchuyot.local"),
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

/**
 * Production-only rules (NODE_ENV=production, not during `next build`). Pure so it can be unit tested.
 * Errors: silent PGlite fallback (no DATABASE_URL), missing FILE_ENCRYPTION_KEY, missing explicit BETTER_AUTH_URL.
 * Warnings: SMTP (no password-reset / OTP mail) and VAPID (no web push) not configured.
 */
export function checkProductionEnv(raw: Record<string, string | undefined>, parsed: Env): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!parsed.DATABASE_URL) errors.push("  - DATABASE_URL: required in production (refusing to fall back to embedded PGlite)");
  if (!parsed.FILE_ENCRYPTION_KEY) errors.push("  - FILE_ENCRYPTION_KEY: required in production (64 hex chars, encrypts uploaded files)");
  if (!raw.BETTER_AUTH_URL?.trim()) errors.push("  - BETTER_AUTH_URL: required in production (the public https URL of the app)");
  if (!parsed.SMTP_HOST) warnings.push("SMTP_HOST is not set: emails (OTP, invitations, reminders) will not be delivered.");
  if (!parsed.VAPID_PUBLIC_KEY || !parsed.VAPID_PRIVATE_KEY) warnings.push("VAPID keys are not set: web push notifications are disabled.");
  return { errors, warnings };
}

function load(): Env {
  if (cached) return cached;
  const raw = { ...process.env } as Record<string, string | undefined>;
  // During `next build` no secrets exist; use a throwaway value so imports don't crash.
  if (!raw.BETTER_AUTH_SECRET && process.env.NEXT_PHASE === "phase-production-build") {
    raw.BETTER_AUTH_SECRET = "build-time-placeholder-secret-not-for-runtime-use";
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Invalid environment configuration:\n${msg}\nSee .env.example (run \`npm run setup\`).`);
  }
  if (raw.NODE_ENV === "production" && raw.NEXT_PHASE !== "phase-production-build") {
    const { errors, warnings } = checkProductionEnv(raw, parsed.data);
    if (errors.length) {
      throw new Error(`Invalid production environment configuration:\n${errors.join("\n")}\nSee .env.example and docs/operations.md.`);
    }
    for (const w of warnings) console.warn(`[env] ${w}`);
  }
  cached = parsed.data;
  return cached;
}

/** Lazy proxy so that merely importing does not validate. */
export const env: Env = new Proxy({} as Env, {
  get: (_t, key: string) => load()[key as keyof Env],
});

/** True only when the dev admin shortcut may be used. Hard-refuses in production. */
export function isDevAdminLoginEnabled(): boolean {
  return process.env.NODE_ENV !== "production" && env.DEV_ADMIN_LOGIN === true;
}
