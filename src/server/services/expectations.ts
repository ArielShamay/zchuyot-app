import { and, eq, inArray } from "drizzle-orm";
import { expectedRefund, yearOf } from "@/lib/engines";
import { assertWrite, db, schema, type TenantContext } from "@/server/dal/_shared";
import { toRateInput } from "@/server/dal/catalog";
import { recomputeClaimTotalsForExpenses } from "@/server/dal/claim-totals";
import { saveExpectedRefund } from "@/server/dal/expenses";

/** Expenses that count towards annual caps and approval quotas. */
const COUNTED = new Set(["pending_submission", "in_claim"]);

/**
 * Recomputes the expected refund of every expense of the household (or of one calendar year) with the pure
 * expectedRefund engine, in chronological order so annual-cap usage and approval quotas accumulate correctly.
 * Call it after: expense created/edited/deleted, rates changed (catalog import), provider learned rate / VAT flag changed,
 * approval created/changed. Claim totals (requested / expected) are refreshed for every touched expense.
 */
export async function recomputeExpectedRefunds(ctx: TenantContext, opts: { year?: number } = {}): Promise<{ examined: number; updated: number }> {
  assertWrite(ctx);
  const E = schema.expenses;
  const conds = [eq(E.householdId, ctx.householdId)];
  const expenses = await db
    .select()
    .from(E)
    .where(and(...conds))
    .orderBy(E.serviceDate, E.createdAt);
  const rows = opts.year ? expenses.filter((e) => yearOf(e.serviceDate) === opts.year) : expenses;
  if (rows.length === 0) return { examined: 0, updated: 0 };

  const entIds = [...new Set(rows.map((e) => e.entitlementId))];
  const [rateRows, providers, approvals] = await Promise.all([
    db.select().from(schema.entitlementRates).where(inArray(schema.entitlementRates.entitlementId, entIds)),
    db.select().from(schema.providers).where(eq(schema.providers.householdId, ctx.householdId)),
    db.select().from(schema.approvals).where(and(eq(schema.approvals.householdId, ctx.householdId), eq(schema.approvals.status, "active"))),
  ]);
  const ratesByEnt = new Map<string, ReturnType<typeof toRateInput>[]>();
  for (const r of rateRows) ratesByEnt.set(r.entitlementId, [...(ratesByEnt.get(r.entitlementId) ?? []), toRateInput(r)]);
  const providerById = new Map(providers.map((p) => [p.id, p]));

  const usage = new Map<string, number>(); // member|entitlement|year -> agorot
  const quotaUsed = new Map<string, number>(); // approvalId -> units
  let updated = 0;
  const changed: string[] = [];

  for (const e of rows) {
    const provider = providerById.get(e.providerId);
    const key = `${e.familyMemberId}|${e.entitlementId}|${yearOf(e.serviceDate)}`;
    const approval = approvals.find(
      (a) =>
        a.entitlementId === e.entitlementId &&
        a.quotaUnits !== null &&
        (!a.providerId || a.providerId === e.providerId) &&
        (!a.familyMemberId || a.familyMemberId === e.familyMemberId) &&
        (!a.issuedAt || a.issuedAt <= e.serviceDate) &&
        (!a.validUntil || a.validUntil >= e.serviceDate),
    );
    const quotaRemaining = approval ? Math.max(0, (approval.quotaUnits as number) - (quotaUsed.get(approval.id) ?? 0)) : null;
    const counted = COUNTED.has(e.status);

    const res = expectedRefund(
      {
        serviceDate: e.serviceDate,
        units: e.units,
        amountPaidAgorot: e.amountPaidAgorot,
        subcategory: provider?.subcategory ?? null,
        providerChargesVat: provider?.chargesVat ?? false,
      },
      ratesByEnt.get(e.entitlementId) ?? [],
      usage.get(key) ?? 0,
      provider?.learnedRateAgorot ?? null,
      { quotaRemainingUnits: quotaRemaining },
    );

    if (counted) {
      if (res.amountAgorot !== null) usage.set(key, (usage.get(key) ?? 0) + res.amountAgorot);
      if (approval) quotaUsed.set(approval.id, (quotaUsed.get(approval.id) ?? 0) + e.units);
    }

    const same = e.expectedRefundAgorot === res.amountAgorot && e.expectedStatus === res.status && e.expectedExplanationHe === res.explanationHe;
    if (!same) {
      await saveExpectedRefund(ctx, e.id, { amountAgorot: res.amountAgorot, status: res.status, explanationHe: res.explanationHe, breakdown: res.breakdown as unknown as Record<string, unknown> });
      updated += 1;
      changed.push(e.id);
    }
  }
  if (changed.length > 0) await recomputeClaimTotalsForExpenses(db, ctx.householdId, changed);
  return { examined: rows.length, updated };
}
