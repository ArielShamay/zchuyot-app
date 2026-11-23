import { and, eq, like, lt, ne, sql } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";
import { db, schema } from "@/db";
import type { TenantContext } from "@/lib/tenant";
import { getStorage } from "@/server/storage";
import {
  DEMO_ACCOUNT_ID,
  DEMO_EMAIL,
  DEMO_HOUSEHOLD_ID,
  DEMO_HOUSEHOLD_PENDING_NAME,
  DEMO_LOGIN_GLOBAL_LIMIT,
  DEMO_LOGIN_LIMIT,
  DEMO_NAME,
  DEMO_USER_ID,
  demoPassword,
} from "@/server/demo";

/**
 * The shared demo account. Created directly in the DB (public sign-up is closed in DEMO_MODE, and the sign-up hook
 * would create a random household). Fixed ids + "on conflict do nothing" make every step idempotent and safe under
 * concurrent first clicks; seeding is claimed atomically so it runs once.
 */

type Seeder = (ctx: TenantContext) => Promise<unknown>;

async function defaultSeeder(ctx: TenantContext) {
  // Imported lazily: the seed pulls in most of the DAL and services.
  const { seedDemoHousehold } = await import("@/server/services/demo-seed");
  return seedDemoHousehold(ctx);
}

export type DemoAccount = { userId: string; householdId: string; seeded: boolean };

/** Ensures the demo user, its credential account, its household + owner membership, and seeded demo data. */
export async function ensureDemoUser(opts: { seed?: Seeder } = {}): Promise<DemoAccount> {
  const U = schema.user;
  // Never take over a real account that happens to hold the address (the demo id is fixed).
  const [byEmail] = await db.select({ id: U.id }).from(U).where(sql`lower(${U.email}) = ${DEMO_EMAIL}`).limit(1);
  if (byEmail && byEmail.id !== DEMO_USER_ID) throw new Error("[demo] the demo e-mail belongs to another account; refusing to use it");

  await db
    .insert(U)
    .values({ id: DEMO_USER_ID, name: DEMO_NAME, email: DEMO_EMAIL, emailVerified: true, role: "admin" })
    .onConflictDoNothing();
  // Role/verification/ban are enforced on every login (an admin could have changed them).
  await db
    .update(U)
    .set({ role: "admin", emailVerified: true, banned: false, banReason: null, banExpires: null })
    .where(and(eq(U.id, DEMO_USER_ID), sql`(${U.role} <> 'admin' or ${U.emailVerified} = false or ${U.banned} = true)`));

  const [acc] = await db
    .select({ id: schema.account.id })
    .from(schema.account)
    .where(and(eq(schema.account.userId, DEMO_USER_ID), eq(schema.account.providerId, "credential")))
    .limit(1);
  if (!acc) {
    await db
      .insert(schema.account)
      .values({ id: DEMO_ACCOUNT_ID, accountId: DEMO_USER_ID, providerId: "credential", userId: DEMO_USER_ID, password: await hashPassword(demoPassword()) })
      .onConflictDoNothing();
  }

  const householdId = await ensureDemoHousehold();
  const seeded = await seedIfUnclaimed(householdId, opts.seed ?? defaultSeeder);
  return { userId: DEMO_USER_ID, householdId, seeded };
}

/** Re-derives the credential password (e.g. after BETTER_AUTH_SECRET rotation). Used when the demo sign-in fails. */
export async function resetDemoPassword(): Promise<void> {
  await db
    .update(schema.account)
    .set({ password: await hashPassword(demoPassword()), updatedAt: new Date() })
    .where(and(eq(schema.account.userId, DEMO_USER_ID), eq(schema.account.providerId, "credential")));
}

async function ensureDemoHousehold(): Promise<string> {
  const M = schema.memberships;
  const [m] = await db.select({ householdId: M.householdId }).from(M).where(and(eq(M.userId, DEMO_USER_ID), eq(M.role, "owner"))).limit(1);
  if (m) return m.householdId;
  await db.insert(schema.households).values({ id: DEMO_HOUSEHOLD_ID, name: DEMO_HOUSEHOLD_PENDING_NAME }).onConflictDoNothing();
  await db.insert(M).values({ householdId: DEMO_HOUSEHOLD_ID, userId: DEMO_USER_ID, role: "owner" }).onConflictDoNothing();
  return DEMO_HOUSEHOLD_ID;
}

/**
 * Atomic claim: only the caller that flips the pending name seeds (row lock serialises concurrent updates, the loser
 * sees the new name and gets no row). On failure the name is restored so the next click retries.
 */
async function seedIfUnclaimed(householdId: string, seed: Seeder): Promise<boolean> {
  const H = schema.households;
  const claimed = await db
    .update(H)
    .set({ name: "משק בית דמו (נטען)" })
    .where(and(eq(H.id, householdId), eq(H.name, DEMO_HOUSEHOLD_PENDING_NAME)))
    .returning({ id: H.id });
  if (claimed.length === 0) return false;
  try {
    await seed({ userId: DEMO_USER_ID, householdId, role: "owner" });
    return true;
  } catch (e) {
    await db.update(H).set({ name: DEMO_HOUSEHOLD_PENDING_NAME }).where(eq(H.id, householdId));
    throw e;
  }
}

// ------------------------------------------------------------------ daily reset

export type DemoResetResult = { reset: boolean; filesDeleted: number; seeded: boolean };

/**
 * Deletes ONLY the demo user's household(s) (every tenant table cascades on household_id) and the files they uploaded,
 * then recreates and re-seeds it. Also restores the demo user's name. No-op when the demo user does not exist.
 */
export async function resetDemoHousehold(opts: { seed?: Seeder } = {}): Promise<DemoResetResult> {
  const [u] = await db.select({ id: schema.user.id }).from(schema.user).where(eq(schema.user.id, DEMO_USER_ID)).limit(1);
  if (!u) return { reset: false, filesDeleted: 0, seeded: false };

  const M = schema.memberships;
  const owned = await db.select({ householdId: M.householdId }).from(M).where(and(eq(M.userId, DEMO_USER_ID), eq(M.role, "owner")));
  let filesDeleted = 0;
  for (const { householdId } of owned) {
    // Only households where the demo user is the sole member (it can't invite helpers, but be safe).
    const [others] = await db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(M).where(and(eq(M.householdId, householdId), ne(M.userId, DEMO_USER_ID)));
    if ((others?.n ?? 0) > 0) continue;
    const docs = await db.select({ key: schema.documents.storageKey }).from(schema.documents).where(eq(schema.documents.householdId, householdId));
    await db.delete(schema.households).where(eq(schema.households.id, householdId));
    filesDeleted += await deleteFiles(docs.map((d) => d.key));
  }
  // Memberships the demo user may have elsewhere (never expected): drop them, the demo account stays isolated.
  await db.delete(M).where(eq(M.userId, DEMO_USER_ID));
  await db.update(schema.user).set({ name: DEMO_NAME, image: null }).where(eq(schema.user.id, DEMO_USER_ID));
  // Push subscriptions are blocked for the demo account; clear any leftovers anyway.
  await db.delete(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.userId, DEMO_USER_ID));

  const { seeded } = await ensureDemoUser(opts);
  return { reset: true, filesDeleted, seeded };
}

async function deleteFiles(keys: string[]): Promise<number> {
  if (keys.length === 0) return 0;
  let storage;
  try {
    storage = getStorage();
  } catch {
    return 0; // storage not configured: rows are gone, orphaned encrypted blobs are unreadable without them
  }
  let n = 0;
  for (const key of keys) {
    try {
      await storage.delete(key);
      n += 1;
    } catch {
      // best effort
    }
  }
  return n;
}

// ------------------------------------------------------------------ rate limit (DB-backed, Better Auth's table)

/**
 * Fixed-window counter per key in the rate_limit table (row id = key, so it never collides with Better Auth's own
 * rows, which are not prefixed "demo-login:"). One atomic upsert; returns the new count and the window start.
 */
async function bump(key: string, windowMs: number, now: number) {
  const R = schema.rateLimit;
  const [row] = await db
    .insert(R)
    .values({ id: key, key, count: 1, lastRequest: now })
    .onConflictDoUpdate({
      target: R.id,
      set: {
        count: sql`case when ${R.lastRequest} <= ${now - windowMs} then 1 else ${R.count} + 1 end`,
        lastRequest: sql`case when ${R.lastRequest} <= ${now - windowMs} then ${now} else ${R.lastRequest} end`,
      },
    })
    .returning({ count: R.count, lastRequest: R.lastRequest });
  return { count: row?.count ?? 1, retryAfter: Math.max(1, Math.ceil((Number(row?.lastRequest ?? now) + windowMs - now) / 1000)) };
}

/** Drops expired demo-login rows so the table stays bounded (one row per active IP per window at most). */
async function pruneDemoLoginRows(windowMs: number, now: number) {
  const R = schema.rateLimit;
  await db.delete(R).where(and(like(R.id, "demo-login:%"), lt(R.lastRequest, now - windowMs)));
}

/** Per-IP limit first (a blocked IP does not burn the global budget), then the global cap across all IPs. */
export async function consumeDemoLoginRate(ip: string, now = Date.now()): Promise<{ allowed: boolean; retryAfter: number }> {
  const windowMs = Math.max(DEMO_LOGIN_LIMIT.window, DEMO_LOGIN_GLOBAL_LIMIT.window) * 1000;
  try {
    await pruneDemoLoginRows(windowMs, now);
  } catch {
    // best effort
  }
  const perIp = await bump(`demo-login:ip:${ip}`, DEMO_LOGIN_LIMIT.window * 1000, now);
  if (perIp.count > DEMO_LOGIN_LIMIT.max) return { allowed: false, retryAfter: perIp.retryAfter };
  const global = await bump("demo-login:global", DEMO_LOGIN_GLOBAL_LIMIT.window * 1000, now);
  if (global.count > DEMO_LOGIN_GLOBAL_LIMIT.max) return { allowed: false, retryAfter: global.retryAfter };
  return { allowed: true, retryAfter: 0 };
}
