import { eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";

/**
 * Fixed-window counters in Better Auth's rate_limit table (row id = our own prefixed key, so it never collides with
 * Better Auth's rows). Works across serverless instances because it lives in the database.
 */
const R = schema.rateLimit;

/** One atomic upsert: +1 in the current window (a new window starts at 1). Returns the count and seconds to wait. */
export async function bump(key: string, windowMs: number, now = Date.now()) {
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

/** True while `key` has reached `limit` inside the current window (does not count an attempt). */
export async function isLimited(key: string, limit: number, windowMs: number, now = Date.now()): Promise<boolean> {
  const [row] = await db.select({ count: R.count, lastRequest: R.lastRequest }).from(R).where(eq(R.id, key)).limit(1);
  return !!row && Number(row.lastRequest) > now - windowMs && row.count >= limit;
}

/** Forgets a key (e.g. after a successful re-authentication). */
export async function resetLimit(key: string): Promise<void> {
  await db.delete(R).where(eq(R.id, key));
}

/** Failed re-authentications (current password / one-time code) per user: 5 per 15 minutes. */
export const REAUTH_LIMIT = { max: 5, windowMs: 15 * 60_000 };
/** Helper invitations per owner: 20 per day. */
export const INVITE_LIMIT = { max: 20, windowMs: 24 * 60 * 60_000 };
