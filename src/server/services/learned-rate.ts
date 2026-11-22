import { and, eq, inArray, sql } from "drizzle-orm";
import { selectRates, suggestLearnedRate, type LearnedRateSuggestion, type RateObservation } from "@/lib/engines";
import { db, schema, type TenantContext } from "@/server/dal/_shared";
import { toRateInput } from "@/server/dal/catalog";
import { setProviderLearnedRate } from "@/server/dal/providers";
import { recomputeExpectedRefunds } from "./expectations";

export type LearnedRateItem = { providerId: string; providerName: string; suggestion: LearnedRateSuggestion };

/**
 * Per-unit amounts the ministry actually paid, per provider: for every claim with payments, received / units.
 * After >= 2 consistent observations a suggestion is returned ("נראה שהאגף מחזיר על X ... לעדכן את הצפי?").
 */
export async function getLearnedRateSuggestions(ctx: TenantContext, now: Date = new Date()): Promise<LearnedRateItem[]> {
  const providers = await db.select().from(schema.providers).where(and(eq(schema.providers.householdId, ctx.householdId), eq(schema.providers.isActive, true)));
  if (providers.length === 0) return [];
  const claims = await db
    .select()
    .from(schema.claims)
    .where(and(eq(schema.claims.householdId, ctx.householdId), inArray(schema.claims.status, ["paid", "partially_paid", "closed"]), inArray(schema.claims.providerId, providers.map((p) => p.id))));
  if (claims.length === 0) return [];
  const claimIds = claims.map((c) => c.id);
  const [allocs, units] = await Promise.all([
    db
      .select({ claimId: schema.paymentAllocations.claimId, total: sql<number>`sum(${schema.paymentAllocations.amountAgorot})`.mapWith(Number), last: sql<string>`max(${schema.payments.receivedOn})` })
      .from(schema.paymentAllocations)
      .innerJoin(schema.payments, eq(schema.payments.id, schema.paymentAllocations.paymentId))
      .where(and(eq(schema.paymentAllocations.householdId, ctx.householdId), inArray(schema.paymentAllocations.claimId, claimIds)))
      .groupBy(schema.paymentAllocations.claimId),
    db
      .select({ claimId: schema.claimExpenses.claimId, units: sql<number>`sum(${schema.expenses.units})`.mapWith(Number) })
      .from(schema.claimExpenses)
      .innerJoin(schema.expenses, eq(schema.expenses.id, schema.claimExpenses.expenseId))
      .where(and(eq(schema.claimExpenses.householdId, ctx.householdId), inArray(schema.claimExpenses.claimId, claimIds)))
      .groupBy(schema.claimExpenses.claimId),
  ]);
  const allocBy = new Map(allocs.map((a) => [a.claimId, a]));
  const unitsBy = new Map(units.map((u) => [u.claimId, u.units]));
  const entIds = [...new Set(providers.map((p) => p.entitlementId).filter((x): x is string => !!x))];
  const rateRows = entIds.length ? await db.select().from(schema.entitlementRates).where(inArray(schema.entitlementRates.entitlementId, entIds)) : [];

  const out: LearnedRateItem[] = [];
  for (const p of providers) {
    const obs: RateObservation[] = [];
    for (const c of claims.filter((x) => x.providerId === p.id)) {
      const a = allocBy.get(c.id);
      const u = unitsBy.get(c.id);
      if (a && u) obs.push({ on: String(a.last), units: u, receivedAgorot: a.total });
    }
    const catalogRate = p.entitlementId
      ? selectRates(rateRows.filter((r) => r.entitlementId === p.entitlementId).map(toRateInput), now.toISOString().slice(0, 10), p.subcategory).find(
          (r) => r.unit !== "per_year" && r.unit !== "percent" && r.amountAgorot !== null,
        )
      : undefined;
    const suggestion = suggestLearnedRate(p.name, obs, { currentLearnedAgorot: p.learnedRateAgorot, catalogUnitRateAgorot: catalogRate?.amountAgorot ?? null });
    if (suggestion) out.push({ providerId: p.id, providerName: p.name, suggestion });
  }
  return out;
}

/** The user accepted the suggestion: store it on the provider and recompute the expected refunds. */
export async function confirmLearnedRate(ctx: TenantContext, providerId: string, rateAgorot: number | null, now: Date = new Date()) {
  const provider = await setProviderLearnedRate(ctx, providerId, rateAgorot, now);
  await recomputeExpectedRefunds(ctx);
  return provider;
}
