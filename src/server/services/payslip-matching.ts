import { daysInMonth, grantExpectations, matchPayments, monthKey, type ExpectedGrantCandidate, type MatchSuggestion, type OpenClaimCandidate } from "@/lib/engines";
import { and, eq } from "drizzle-orm";
import { assertWrite, db, schema, type TenantContext } from "@/server/dal/_shared";
import { conflict, notFound } from "@/server/dal/errors";
import { loadCatalogForEngines } from "@/server/dal/catalog";
import { listClaims } from "@/server/dal/claims";
import { allocatePaymentTx, createPaymentTx, type AllocationInput } from "@/server/dal/payments";
import { claimPayslipLineTx, getPayslip } from "@/server/dal/payslips";
import { loadEngineInputs, loadUsageCodes } from "./eligibility";

const MATCHABLE = ["submitted", "in_review", "needs_completion", "approved", "partially_paid", "appealed"] as const;

/** Ranked match suggestions (claims, expected automatic grants) for every unmatched line of a payslip. */
export async function suggestMatchesForPayslip(ctx: TenantContext, payslipId: string): Promise<MatchSuggestion[]> {
  const ps = await getPayslip(ctx, payslipId);
  if (!ps) throw notFound("התלוש");
  const [claims, catalog, inputs, usage] = await Promise.all([listClaims(ctx, { status: [...MATCHABLE], limit: 1000 }), loadCatalogForEngines(), loadEngineInputs(ctx), loadUsageCodes(ctx)]);
  const month = monthKey(ps.payslip.month);
  const grants: ExpectedGrantCandidate[] = grantExpectations(inputs.profile, inputs.family, catalog, month, { inUseCodes: usage.inUse, dismissedCodes: usage.dismissed }).map((g) => ({
    key: `${g.entitlementCode}:${g.month}`,
    entitlementCode: g.entitlementCode,
    nameHe: g.nameHe,
    month: g.month,
    payslipCode: g.payslipCode,
    expectedAgorot: g.expectedAgorot,
  }));
  const candidates: OpenClaimCandidate[] = claims.map((c) => ({
    id: c.id,
    labelHe: [c.providerName, c.periodLabel].filter(Boolean).join(" ") || "בקשה",
    status: c.status,
    expectedAgorot: c.expectedAgorot,
    requestedAgorot: c.requestedAgorot,
    allocatedAgorot: c.receivedAgorot,
    submittedOn: c.submittedAt ? c.submittedAt.toISOString().slice(0, 10) : null,
  }));
  const items = ps.lines.filter((l) => !l.matched && l.currentAgorot > 0).map((l) => ({ id: l.id, amountAgorot: l.currentAgorot, month: ps.payslip.month, code: l.code, label: l.label }));
  return matchPayments(items, candidates, grants);
}

/**
 * Turns a payslip line into a payment (received on the last day of the payslip month), optionally allocating it
 * (claims and / or grant entitlements), and marks the line as matched. One transaction, and idempotent: the line is
 * claimed with an atomic `matched=false -> true` update first, so a retry / double click fails with a conflict
 * instead of creating a second payment (a unique index on payments(household_id, payslip_line_id) backs this up).
 */
export async function createPaymentFromPayslipLine(ctx: TenantContext, lineId: string, allocations: AllocationInput[] = [], now: Date = new Date()) {
  assertWrite(ctx);
  return db.transaction(async (tx) => {
    const line = await claimPayslipLineTx(tx, ctx, lineId);
    if (!line) {
      const exists = await tx.select({ id: schema.payslipLines.id }).from(schema.payslipLines).where(and(eq(schema.payslipLines.id, lineId), eq(schema.payslipLines.householdId, ctx.householdId))).limit(1);
      if (exists.length === 0) throw notFound("שורת התלוש");
      throw conflict("השורה הזו כבר הותאמה.");
    }
    const [ps] = await tx.select({ month: schema.payslips.month }).from(schema.payslips).where(and(eq(schema.payslips.id, line.payslipId), eq(schema.payslips.householdId, ctx.householdId))).limit(1);
    if (!ps) throw notFound("התלוש");
    const [y, m] = ps.month.split("-").map(Number);
    const payment = await createPaymentTx(tx, ctx, {
      receivedOn: `${ps.month.slice(0, 8)}${String(daysInMonth(y, m)).padStart(2, "0")}`,
      payslipMonth: ps.month,
      amountAgorot: line.currentAgorot,
      source: "payslip",
      payslipLineId: line.id,
      description: line.label,
    });
    if (allocations.length > 0) await allocatePaymentTx(tx, ctx, payment.id, allocations, now);
    return payment;
  });
}
