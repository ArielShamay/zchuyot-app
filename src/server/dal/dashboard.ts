import { and, eq, inArray, sql } from "drizzle-orm";
import {
  capUtilization,
  groupExpenses,
  selectRates,
  summarizeYear,
  yearOf,
  type CapUtilization,
  type ClaimRow as AggClaim,
  type ExpenseRow as AggExpense,
  type GroupSummary,
  type PaymentRow as AggPayment,
  type YearSummary,
} from "@/lib/engines";
import { db, schema, type TenantContext } from "./_shared";
import { allocatedByClaim } from "./claims";
import { toRateInput } from "./catalog";

const E = schema.expenses;

async function loadAggInputs(ctx: TenantContext) {
  const [payments, allocRows, claims, expenses] = await Promise.all([
    db.select().from(schema.payments).where(eq(schema.payments.householdId, ctx.householdId)),
    db
      .select({ paymentId: schema.paymentAllocations.paymentId, total: sql<number>`sum(${schema.paymentAllocations.amountAgorot})`.mapWith(Number) })
      .from(schema.paymentAllocations)
      .where(eq(schema.paymentAllocations.householdId, ctx.householdId))
      .groupBy(schema.paymentAllocations.paymentId),
    db
      .select({
        c: schema.claims,
        firstService: sql<string | null>`(select min(e.service_date) from claim_expenses ce join expenses e on e.id = ce.expense_id where ce.claim_id = claims.id)`,
      })
      .from(schema.claims)
      .where(eq(schema.claims.householdId, ctx.householdId)),
    db.select().from(E).where(eq(E.householdId, ctx.householdId)),
  ]);
  const alloc = new Map(allocRows.map((r) => [r.paymentId, r.total]));
  const received = await allocatedByClaim(db, ctx.householdId, claims.map((r) => r.c.id));
  const aggPayments: AggPayment[] = payments.map((p) => ({ receivedOn: p.receivedOn, amountAgorot: p.amountAgorot, allocatedAgorot: alloc.get(p.id) ?? 0 }));
  const aggClaims: AggClaim[] = claims.map(({ c, firstService }) => ({
    id: c.id,
    status: c.status,
    year: firstService ? yearOf(String(firstService)) : (c.submittedAt ?? c.createdAt).getUTCFullYear(),
    requestedAgorot: c.requestedAgorot,
    expectedAgorot: c.expectedAgorot,
    receivedAgorot: received.get(c.id) ?? 0,
    gapReason: c.gapReason,
  }));
  const aggExpenses: (AggExpense & { entitlementId: string })[] = expenses.map((e) => ({
    serviceDate: e.serviceDate,
    status: e.status,
    amountPaidAgorot: e.amountPaidAgorot,
    expectedRefundAgorot: e.expectedRefundAgorot,
    providerId: e.providerId,
    familyMemberId: e.familyMemberId,
    entitlementId: e.entitlementId,
  }));
  return { aggPayments, aggClaims, aggExpenses };
}

/** Per calendar year: received, in transit, not submitted, own participation, unexplained gap. */
export async function getYearSummary(ctx: TenantContext, year: number): Promise<YearSummary> {
  const { aggPayments, aggClaims, aggExpenses } = await loadAggInputs(ctx);
  return summarizeYear(year, aggPayments, aggClaims, aggExpenses);
}

export type NamedGroup = GroupSummary & { name: string };

/** Per provider or per beneficiary for a year. */
export async function getYearBreakdown(ctx: TenantContext, year: number, by: "provider" | "beneficiary"): Promise<NamedGroup[]> {
  const { aggExpenses } = await loadAggInputs(ctx);
  const groups = groupExpenses(year, aggExpenses, (e) => (by === "provider" ? e.providerId : e.familyMemberId));
  const names = new Map<string, string>();
  if (by === "provider") for (const p of await db.select({ id: schema.providers.id, name: schema.providers.name }).from(schema.providers).where(eq(schema.providers.householdId, ctx.householdId))) names.set(p.id, p.name);
  else for (const m of await db.select({ id: schema.familyMembers.id, name: schema.familyMembers.name }).from(schema.familyMembers).where(eq(schema.familyMembers.householdId, ctx.householdId))) names.set(m.id, m.name);
  return groups.map((g) => ({ ...g, name: names.get(g.key) ?? "לא ידוע" }));
}

export type CapRow = CapUtilization & { entitlementId: string; entitlementName: string; familyMemberId: string; memberName: string; year: number };

/** Annual cap utilisation per beneficiary and entitlement (only where the catalog publishes an annual cap). */
export async function getCapUtilization(ctx: TenantContext, year: number): Promise<CapRow[]> {
  const rows = await db
    .select({ e: E, member: schema.familyMembers.name, ent: schema.entitlements })
    .from(E)
    .innerJoin(schema.familyMembers, eq(schema.familyMembers.id, E.familyMemberId))
    .innerJoin(schema.entitlements, eq(schema.entitlements.id, E.entitlementId))
    .where(and(eq(E.householdId, ctx.householdId), sql`${E.serviceDate} >= ${`${year}-01-01`}`, sql`${E.serviceDate} <= ${`${year}-12-31`}`, sql`${E.status} in ('pending_submission','in_claim')`));
  if (rows.length === 0) return [];
  const entIds = [...new Set(rows.map((r) => r.ent.id))];
  const rates = await db.select().from(schema.entitlementRates).where(inArray(schema.entitlementRates.entitlementId, entIds));
  const out = new Map<string, CapRow>();
  for (const r of rows) {
    const date = r.e.serviceDate;
    const cap = selectRates(rates.filter((x) => x.entitlementId === r.ent.id).map(toRateInput), date, null).find((x) => x.unit === "per_year" && x.amountAgorot !== null);
    if (!cap) continue;
    const key = `${r.e.familyMemberId}|${r.ent.id}`;
    const prev = out.get(key);
    const used = (prev?.usedAgorot ?? 0) + (r.e.expectedRefundAgorot ?? 0);
    out.set(key, { ...capUtilization(key, cap.amountAgorot as number, used), entitlementId: r.ent.id, entitlementName: r.ent.nameHe, familyMemberId: r.e.familyMemberId, memberName: r.member, year });
  }
  return [...out.values()].sort((a, b) => b.pct - a.pct);
}

/** Years that have any expense or payment (newest first), for the year picker. */
export async function listActiveYears(ctx: TenantContext): Promise<number[]> {
  const [a, b] = await Promise.all([
    db.select({ y: sql<number>`distinct extract(year from ${E.serviceDate})::int` }).from(E).where(eq(E.householdId, ctx.householdId)),
    db.select({ y: sql<number>`distinct extract(year from ${schema.payments.receivedOn})::int` }).from(schema.payments).where(eq(schema.payments.householdId, ctx.householdId)),
  ]);
  return [...new Set([...a, ...b].map((r) => Number(r.y)))].sort((x, y) => y - x);
}
