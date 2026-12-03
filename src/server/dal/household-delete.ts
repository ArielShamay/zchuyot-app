import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { assertOwner, db, schema, type TenantContext } from "./_shared";
import { conflict } from "./errors";

const M = schema.memberships;

async function storageKeysOf(householdIds: string[]): Promise<string[]> {
  if (householdIds.length === 0) return [];
  const rows = await db.select({ k: schema.documents.storageKey }).from(schema.documents).where(inArray(schema.documents.householdId, householdIds));
  return rows.map((r) => r.k);
}

/**
 * Owner only. Permanently deletes the household and everything in it (all tables cascade on household_id).
 * Returns the storage keys of its documents so the caller can delete the encrypted files.
 */
export async function deleteHousehold(ctx: TenantContext): Promise<{ storageKeys: string[] }> {
  assertOwner(ctx);
  const storageKeys = await storageKeysOf([ctx.householdId]);
  await db.delete(schema.households).where(eq(schema.households.id, ctx.householdId));
  return { storageKeys };
}

/**
 * Deletes the caller's account. Households where the caller is the only member are deleted with all their data.
 * A household with other members where the caller is the only owner blocks the deletion (transfer ownership first).
 * Memberships in other households simply disappear (cascade). Returns storage keys to delete.
 */
export async function deleteAccount(ctx: TenantContext): Promise<{ storageKeys: string[]; householdsDeleted: number }> {
  const mine = await db.select().from(M).where(eq(M.userId, ctx.userId));
  const toDelete: string[] = [];
  for (const m of mine) {
    const [counts] = await db
      .select({
        members: sql<number>`count(*)`.mapWith(Number),
        owners: sql<number>`count(*) filter (where ${M.role} = 'owner')`.mapWith(Number),
      })
      .from(M)
      .where(eq(M.householdId, m.householdId));
    if (counts.members <= 1) toDelete.push(m.householdId);
    else if (m.role === "owner" && counts.owners <= 1) {
      throw conflict("אתם הבעלים היחידים של משק בית משותף. כדי למחוק את החשבון, העבירו קודם בעלות לאדם אחר או הסירו את המלווים.");
    }
  }
  const storageKeys = await storageKeysOf(toDelete);
  if (toDelete.length > 0) await db.delete(schema.households).where(inArray(schema.households.id, toDelete));
  await db.delete(schema.user).where(eq(schema.user.id, ctx.userId));
  return { storageKeys, householdsDeleted: toDelete.length };
}

const SOLE_OWNER = "אתם הבעלים היחידים של משק בית משותף. כדי למחוק את החשבון, העבירו קודם בעלות לאדם אחר או הסירו את המלווים.";

/** Why the account cannot be deleted right now (sole owner of a shared household), or null. Checked before re-auth. */
export async function accountDeletionBlocker(ctx: TenantContext): Promise<string | null> {
  const mine = await db.select().from(M).where(eq(M.userId, ctx.userId));
  for (const m of mine) {
    if (m.role !== "owner") continue;
    const [counts] = await db
      .select({
        members: sql<number>`count(*)`.mapWith(Number),
        owners: sql<number>`count(*) filter (where ${M.role} = 'owner')`.mapWith(Number),
      })
      .from(M)
      .where(eq(M.householdId, m.householdId));
    if (counts.members > 1 && counts.owners <= 1) return SOLE_OWNER;
  }
  return null;
}

/**
 * After a user accepts an invitation, their auto-created personal household (empty, only member) is redundant and would
 * make "primary household" ambiguous. Removes it only if it holds no data at all. Returns how many were removed.
 */
export async function discardPristineHouseholds(userId: string, keepHouseholdId: string): Promise<number> {
  const mine = await db.select().from(M).where(and(eq(M.userId, userId), ne(M.householdId, keepHouseholdId)));
  let removed = 0;
  for (const m of mine) {
    if (m.role !== "owner") continue;
    const [others] = await db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(M).where(eq(M.householdId, m.householdId));
    if (others.n !== 1) continue;
    const count = async (table: { householdId: never }): Promise<number> => {
      const rows = (await db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(table as never).where(eq(table.householdId, m.householdId))) as { n: number }[];
      return rows[0]?.n ?? 0;
    };
    const tables = [schema.expenses, schema.claims, schema.payments, schema.documents, schema.payslips, schema.providers, schema.inquiries] as unknown as { householdId: never }[];
    let total = 0;
    for (const tb of tables) total += await count(tb);
    if (total > 0) continue;
    await db.delete(schema.households).where(eq(schema.households.id, m.householdId));
    removed += 1;
  }
  return removed;
}
