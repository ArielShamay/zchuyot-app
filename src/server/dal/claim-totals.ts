import { and, eq, inArray, sql } from "drizzle-orm";
import { schema, type Executor } from "./_shared";

/**
 * Internal (household passed explicitly, always filtered): requested = sum paid of the claim's expenses,
 * expected = sum of expected refunds, or null when any expense has no known expected refund.
 */
export async function recomputeClaimTotals(ex: Executor, householdId: string, claimId: string): Promise<void> {
  const E = schema.expenses;
  const [r] = await ex
    .select({
      n: sql<number>`count(*)`.mapWith(Number),
      requested: sql<number>`coalesce(sum(${E.amountPaidAgorot}),0)`.mapWith(Number),
      expected: sql<number>`coalesce(sum(${E.expectedRefundAgorot}),0)`.mapWith(Number),
      unknown: sql<number>`count(*) filter (where ${E.expectedRefundAgorot} is null)`.mapWith(Number),
    })
    .from(schema.claimExpenses)
    .innerJoin(E, eq(E.id, schema.claimExpenses.expenseId))
    .where(and(eq(schema.claimExpenses.claimId, claimId), eq(schema.claimExpenses.householdId, householdId)));
  await ex
    .update(schema.claims)
    .set({
      requestedAgorot: r.requested,
      expectedAgorot: r.n === 0 || r.unknown > 0 ? null : r.expected,
      updatedAt: new Date(),
    })
    .where(and(eq(schema.claims.id, claimId), eq(schema.claims.householdId, householdId)));
}

export async function recomputeClaimTotalsForExpenses(ex: Executor, householdId: string, expenseIds: string[]): Promise<void> {
  if (expenseIds.length === 0) return;
  const rows = await ex
    .select({ claimId: schema.claimExpenses.claimId })
    .from(schema.claimExpenses)
    .where(and(eq(schema.claimExpenses.householdId, householdId), inArray(schema.claimExpenses.expenseId, expenseIds)));
  for (const claimId of new Set(rows.map((r) => r.claimId))) await recomputeClaimTotals(ex, householdId, claimId);
}
