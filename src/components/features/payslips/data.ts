import { detectMissingGrants, grantExpectations } from "@/lib/engines";
import type { MatchSuggestion } from "@/lib/engines";
import type { TenantContext } from "@/lib/tenant";
import { getEntitlementByCode, getPayment, listClaims, listPayments, loadCatalogForEngines } from "@/server/dal";
import { loadEngineInputs, loadUsageCodes } from "@/server/services/eligibility";
import { suggestMatchesForPayslip } from "@/server/services/payslip-matching";

export type SuggestionView = {
  kind: MatchSuggestion["kind"];
  confidence: number;
  reasonHe: string;
  targets: { type: "claim" | "grant"; id: string; entitlementCode?: string; amountAgorot: number; label: string }[];
};

/** Suggestions grouped per payslip line, with human labels for each target. */
export async function loadSuggestions(ctx: TenantContext, payslipId: string, claimLabels: Map<string, string>, grantLabels: Map<string, string>) {
  const raw = await suggestMatchesForPayslip(ctx, payslipId);
  const byLine = new Map<string, SuggestionView[]>();
  for (const s of raw) {
    const view: SuggestionView = {
      kind: s.kind,
      confidence: s.confidence,
      reasonHe: s.reasonHe,
      targets: s.targets.map((t) =>
        t.type === "claim"
          ? { type: "claim" as const, id: t.id, amountAgorot: t.amountAgorot, label: claimLabels.get(t.id) ?? "בקשה" }
          : { type: "grant" as const, id: t.id, entitlementCode: t.entitlementCode, amountAgorot: t.amountAgorot, label: grantLabels.get(t.entitlementCode) ?? "מענק" },
      ),
    };
    byLine.set(s.itemId, [...(byLine.get(s.itemId) ?? []), view]);
  }
  return byLine;
}

export type MonthSummary = {
  receivedAgorot: number;
  closedClaims: number;
  missingGrants: { code: string; name: string; expectedAgorot: number | null; reasonHe: string }[];
  unmatchedLines: number;
};

/** The monthly sentence: money that came in as refunds, claims that closed, expected grants that did not appear. */
export async function loadMonthSummary(
  ctx: TenantContext,
  month: string,
  lines: { code: string | null; label: string; currentAgorot: number; matched: boolean }[],
): Promise<MonthSummary> {
  const monthKey = month.slice(0, 7);
  const [payments, claims, catalog, inputs, usage] = await Promise.all([
    listPayments(ctx, { payslipMonth: month, limit: 500 }),
    listClaims(ctx, { limit: 1000 }),
    loadCatalogForEngines(),
    loadEngineInputs(ctx),
    loadUsageCodes(ctx),
  ]);
  const details = await Promise.all(payments.map((p) => getPayment(ctx, p.id)));
  const codeById = new Map(catalog.filter((c) => c.id).map((c) => [c.id as string, c.code]));
  const claimStatus = new Map(claims.map((c) => [c.id, c.status]));

  let received = 0;
  const closed = new Set<string>();
  const grantAllocs: { entitlementCode: string; month: string }[] = [];
  for (const d of details) {
    if (!d) continue;
    for (const a of d.allocations) {
      received += a.amountAgorot;
      if (a.claimId) {
        const st = claimStatus.get(a.claimId);
        if (st === "paid" || st === "closed") closed.add(a.claimId);
      }
      const code = a.entitlementId ? codeById.get(a.entitlementId) : null;
      if (code) grantAllocs.push({ entitlementCode: code, month: monthKey });
    }
  }

  const expected = grantExpectations(inputs.profile, inputs.family, catalog, monthKey, { inUseCodes: usage.inUse, dismissedCodes: usage.dismissed });
  const missing = detectMissingGrants(
    expected,
    lines.map((l) => ({ code: l.code, label: l.label, currentAgorot: l.currentAgorot })),
    grantAllocs,
  );
  return {
    receivedAgorot: received,
    closedClaims: closed.size,
    missingGrants: missing.map((m) => ({ code: m.entitlementCode, name: m.nameHe, expectedAgorot: m.expectedAgorot, reasonHe: m.reasonHe })),
    unmatchedLines: lines.filter((l) => !l.matched && l.currentAgorot > 0).length,
  };
}

/** "How to read a payslip" from the official process record (summary + quotes with their source). */
export async function loadColumnsExplainer() {
  const data = await getEntitlementByCode("process-read-payslip");
  if (!data) return null;
  return {
    summary: data.entitlement.summaryHe,
    quotes: data.citations.map((c) => ({ id: c.citationId, quote: c.quoteHe, url: c.url, title: c.title, fetchedAt: c.fetchedAt })),
  };
}
