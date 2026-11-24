import { db as defaultDb, schema, type Db } from "@/db";

/** Name of the empty household every new account gets. */
export const PERSONAL_HOUSEHOLD_NAME = "משק הבית שלי";

/**
 * First sign-up (any method: Google, email, email code) gets its OWN new, EMPTY household with the user as the only
 * owner. Nothing is copied or seeded (demo data is only ever loaded into the shared demo account, or by an explicit
 * operator script). Called from Better Auth's `databaseHooks.user.create.after` in src/server/auth.ts.
 */
export async function createPersonalHousehold(userId: string, db: Db = defaultDb): Promise<{ householdId: string }> {
  const [h] = await db.insert(schema.households).values({ name: PERSONAL_HOUSEHOLD_NAME }).returning({ id: schema.households.id });
  await db.insert(schema.memberships).values({ householdId: h.id, userId, role: "owner" });
  return { householdId: h.id };
}
