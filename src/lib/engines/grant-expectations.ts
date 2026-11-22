import { selectRates } from "./expected-refund";
import { matchOne, type EligibilityStatus } from "./eligibility-matcher";
import type { CatalogEntitlement, FamilyMemberInput, ProfileInput } from "./types";

/** month = "YYYY-MM" */
export type ExpectedGrant = {
  entitlementCode: string;
  entitlementId?: string;
  nameHe: string;
  month: string;
  payslipCode: string | null;
  /** from the official catalog only; null when not published */
  expectedAgorot: number | null;
  certainty: "likely" | "possible";
  eligibility: EligibilityStatus;
};

/**
 * Automatic grants (model ד) expected in the given month, from the profile and the catalog.
 * Only entitlements whose official record names the payment month (pays_in_month) are included.
 */
export function grantExpectations(
  profile: ProfileInput | null,
  family: FamilyMemberInput[],
  catalog: CatalogEntitlement[],
  month: string,
  opts: { inUseCodes?: ReadonlySet<string>; dismissedCodes?: ReadonlySet<string> } = {},
): ExpectedGrant[] {
  const monthNum = Number(month.slice(5, 7));
  const firstDay = `${month}-01`;
  const out: ExpectedGrant[] = [];
  for (const e of catalog) {
    if (e.paymentModel !== "automatic_grant" || e.paysInMonth !== monthNum) continue;
    const el = matchOne(e, { profile, family, refDate: firstDay, inUseCodes: opts.inUseCodes, dismissedCodes: opts.dismissedCodes });
    if (el.status === "not_eligible") continue;
    const rates = selectRates(e.rates ?? [], firstDay).filter((r) => r.amountAgorot !== null && (r.unit === "one_time" || r.unit === "per_year"));
    const distinct = new Set(rates.map((r) => r.amountAgorot));
    out.push({
      entitlementCode: e.code,
      entitlementId: e.id,
      nameHe: e.nameHe,
      month,
      payslipCode: e.payslipCode ?? null,
      expectedAgorot: distinct.size === 1 ? (rates[0].amountAgorot as number) : null,
      certainty: el.status === "needs_check" ? "possible" : "likely",
      eligibility: el.status,
    });
  }
  return out;
}

export type PayslipLineLite = { code: string | null; label: string; currentAgorot: number };
export type GrantAllocationLite = { entitlementCode: string; month: string };

export type MissingGrant = ExpectedGrant & { reasonHe: string };

/**
 * After the payslip of `month` has been entered/matched: which expected grants did not show up?
 * A grant counts as received if the payslip has a line with its code, or a payment was allocated to it in that month.
 * Without a known payslip code and without an allocation, the grant is reported as "not identified" (calm wording).
 */
export function detectMissingGrants(
  expected: ExpectedGrant[],
  payslipLines: PayslipLineLite[],
  allocations: GrantAllocationLite[],
): MissingGrant[] {
  const missing: MissingGrant[] = [];
  for (const g of expected) {
    if (g.certainty !== "likely") continue;
    const byAllocation = allocations.some((a) => a.entitlementCode === g.entitlementCode && a.month === g.month);
    const byCode = g.payslipCode !== null && payslipLines.some((l) => l.code === g.payslipCode && l.currentAgorot > 0);
    if (byAllocation || byCode) continue;
    missing.push({
      ...g,
      reasonHe:
        g.payslipCode !== null
          ? `לא מופיעה בתלוש שורה עם קוד ${g.payslipCode} עבור ${g.nameHe}.`
          : `לא זוהה בתלוש תשלום עבור ${g.nameHe}.`,
    });
  }
  return missing;
}
