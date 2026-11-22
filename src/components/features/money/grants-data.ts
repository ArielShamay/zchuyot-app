import { grantExpectations, todayIso, type ExpectedGrant } from "@/lib/engines";
import type { TenantContext } from "@/lib/tenant";
import { getEntitlementByCode, getPayment, getPayslip, listPayments, listPayslips, loadCatalogForEngines } from "@/server/dal";
import { loadEngineInputs, loadUsageCodes } from "@/server/services/eligibility";

export type GrantStatus = "received" | "expected" | "missing";
export type GrantCell = {
  code: string;
  name: string;
  expectedAgorot: number | null;
  payslipCode: string | null;
  possible: boolean;
  status: GrantStatus;
  /** Past month without an entered payslip: we cannot tell whether it came. */
  unchecked: boolean;
};
export type GrantMonth = { month: string; monthNumber: number; hasPayslip: boolean; grants: GrantCell[] };
export type GrantSource = { code: string; name: string; url: string; title: string | null; quote: string; fetchedAt: Date | null };

/** 12 months of expected automatic grants for the household's profile, with status from payslips and allocations. */
export async function loadGrantCalendar(ctx: TenantContext, year: number, now: Date = new Date()) {
  const todayMonth = todayIso(now).slice(0, 7);
  const [catalog, inputs, usage, payslips, payments] = await Promise.all([
    loadCatalogForEngines(),
    loadEngineInputs(ctx),
    loadUsageCodes(ctx),
    listPayslips(ctx, { year }),
    listPayments(ctx, { year, limit: 500 }),
  ]);
  const codeById = new Map(catalog.filter((c) => c.id).map((c) => [c.id as string, c.code]));
  const [slipDetails, payDetails] = await Promise.all([Promise.all(payslips.map((p) => getPayslip(ctx, p.id))), Promise.all(payments.map((p) => getPayment(ctx, p.id)))]);

  const linesByMonth = new Map<string, { code: string | null; label: string; currentAgorot: number }[]>();
  for (const d of slipDetails) if (d) linesByMonth.set(d.payslip.month.slice(0, 7), d.lines.map((l) => ({ code: l.code, label: l.label, currentAgorot: l.currentAgorot })));
  const allocs: { entitlementCode: string; month: string }[] = [];
  for (const d of payDetails) {
    if (!d) continue;
    const m = (d.payment.payslipMonth ?? d.payment.receivedOn).slice(0, 7);
    for (const a of d.allocations) {
      const code = a.entitlementId ? codeById.get(a.entitlementId) : null;
      if (code) allocs.push({ entitlementCode: code, month: m });
    }
  }

  const months: GrantMonth[] = [];
  const seen = new Set<string>();
  for (let n = 1; n <= 12; n++) {
    const key = `${year}-${String(n).padStart(2, "0")}`;
    const expected: ExpectedGrant[] = grantExpectations(inputs.profile, inputs.family, catalog, key, { inUseCodes: usage.inUse, dismissedCodes: usage.dismissed });
    const lines = linesByMonth.get(key);
    const past = key < todayMonth;
    const grants: GrantCell[] = expected.map((g) => {
      seen.add(g.entitlementCode);
      const found = allocs.some((a) => a.entitlementCode === g.entitlementCode && a.month === key) || (g.payslipCode !== null && (lines ?? []).some((l) => l.code === g.payslipCode && l.currentAgorot > 0));
      const missing = !found && past && Boolean(lines) && g.certainty === "likely";
      return {
        code: g.entitlementCode,
        name: g.nameHe,
        expectedAgorot: g.expectedAgorot,
        payslipCode: g.payslipCode,
        possible: g.certainty === "possible",
        status: found ? "received" : missing ? "missing" : "expected",
        unchecked: !found && past && !lines,
      };
    });
    months.push({ month: key, monthNumber: n, hasPayslip: Boolean(lines), grants });
  }

  const sources: GrantSource[] = [];
  for (const code of seen) {
    const ent = await getEntitlementByCode(code);
    const c = ent?.citations[0];
    if (ent && c) sources.push({ code, name: ent.entitlement.nameHe, url: c.url, title: c.title, quote: c.quoteHe, fetchedAt: c.fetchedAt });
  }
  return { months, sources, todayMonth };
}
