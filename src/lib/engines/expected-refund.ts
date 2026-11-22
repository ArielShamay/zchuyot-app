import { yearOf, type IsoDate } from "./dates";
import { formatAgorot } from "./format";
import type { ExpectedStatus, RateInput, RateUnit } from "./types";
import { addVat, vatRateBpOn, type VatEntry, VAT_TABLE } from "./vat";

export type ExpenseInput = {
  serviceDate: IsoDate;
  /** sessions or months, depending on the rate unit */
  units: number;
  /** what was actually paid (incl. VAT when vatIncluded) */
  amountPaidAgorot: number;
  subcategory?: string | null;
  /** the provider issues VAT invoices (עוסק מורשה) */
  providerChargesVat?: boolean;
};

export type ExpectedContext = {
  /** Remaining approved units for the matching approval; null/undefined = no quota known. */
  quotaRemainingUnits?: number | null;
  vatTable?: readonly VatEntry[];
};

export type RefundBreakdown = {
  basis: "rate" | "learned" | "percent" | "paid_only";
  rateId: string | null;
  rateLabelHe: string | null;
  rateUnit: RateUnit | null;
  /** rate per unit as published */
  unitRateAgorot: number | null;
  /** rate per unit after VAT adjustment (what the ministry is expected to pay per unit) */
  unitRateEffectiveAgorot: number | null;
  vatApplied: boolean;
  vatRateBp: number | null;
  vatUnknown: boolean;
  units: number;
  effectiveUnits: number;
  paidAgorot: number;
  /** min(paid share, rate total) before the annual cap */
  beforeAnnualCapAgorot: number | null;
  annualCapAgorot: number | null;
  annualRemainingBeforeAgorot: number | null;
  annualRateId: string | null;
  /** paid - expected (own participation); null when unknown */
  selfParticipationAgorot: number | null;
};

export type ExpectedRefundResult = {
  /** null = unknown (no official rate). Never 0 for "unknown". */
  amountAgorot: number | null;
  status: ExpectedStatus;
  explanationHe: string;
  breakdown: RefundBreakdown;
};

const norm = (s: string | null | undefined): string => (s ?? "").trim().toLowerCase();

export function rateIsValidOn(rate: RateInput, date: IsoDate): boolean {
  if (rate.validFrom && date < rate.validFrom) return false;
  if (rate.validTo && date > rate.validTo) return false;
  return true;
}

/** Rates in force on `date` that match the subcategory (exact first, then generic). */
export function selectRates(rates: readonly RateInput[], date: IsoDate, subcategory?: string | null): RateInput[] {
  const valid = rates.filter((r) => rateIsValidOn(r, date));
  const sub = norm(subcategory);
  if (sub) {
    const exact = valid.filter((r) => norm(r.subcategory) === sub);
    if (exact.length) return exact;
  }
  return valid.filter((r) => !norm(r.subcategory));
}

type Picked = { rate: RateInput | null; ambiguous: boolean };

function pickLatest(candidates: RateInput[]): Picked {
  if (candidates.length === 0) return { rate: null, ambiguous: false };
  const sorted = [...candidates].sort((a, b) => (b.validFrom ?? "").localeCompare(a.validFrom ?? ""));
  const top = sorted[0];
  const ties = sorted.filter((r) => (r.validFrom ?? "") === (top.validFrom ?? ""));
  const distinct = new Set(ties.map((r) => `${r.amountAgorot}|${r.unit}|${r.vat}`));
  return { rate: top, ambiguous: distinct.size > 1 };
}

const UNIT_LABEL: Partial<Record<RateUnit, [string, string]>> = {
  per_session: ["מפגש", "מפגשים"],
  per_hour: ["שעה", "שעות"],
  per_month: ["חודש", "חודשים"],
  per_day: ["יום", "ימים"],
  per_night: ["לילה", "לילות"],
};

function unitPhrase(unit: RateUnit, n: number): string {
  const l = UNIT_LABEL[unit];
  return l ? (n === 1 ? l[0] : l[1]) : "יחידות";
}

function perUnitPhrase(unit: RateUnit): string {
  const l = UNIT_LABEL[unit];
  return l ? `ל${l[0]}` : "";
}

function emptyBreakdown(expense: ExpenseInput): RefundBreakdown {
  return {
    basis: "paid_only",
    rateId: null,
    rateLabelHe: null,
    rateUnit: null,
    unitRateAgorot: null,
    unitRateEffectiveAgorot: null,
    vatApplied: false,
    vatRateBp: null,
    vatUnknown: false,
    units: Math.max(1, Math.round(expense.units || 1)),
    effectiveUnits: Math.max(1, Math.round(expense.units || 1)),
    paidAgorot: Math.max(0, Math.round(expense.amountPaidAgorot)),
    beforeAnnualCapAgorot: null,
    annualCapAgorot: null,
    annualRemainingBeforeAgorot: null,
    annualRateId: null,
    selfParticipationAgorot: null,
  };
}

function unknown(expense: ExpenseInput, reasonHe: string): ExpectedRefundResult {
  return {
    amountAgorot: null,
    status: "unknown",
    explanationHe: reasonHe,
    breakdown: emptyBreakdown(expense),
  };
}

/**
 * Expected refund = min( paid , rate x units | monthly cap x months , remaining annual cap ).
 * - Rate chosen by service date and subcategory.
 * - If the rate excludes VAT and the provider charges VAT, VAT (by service date) is added to the rate.
 * - A provider's learned rate (confirmed by the user) replaces the official per-unit rate.
 * - No official rate -> amount null + status "unknown" (never 0).
 * - Units beyond the approved quota are not refunded ("over_quota").
 */
export function expectedRefund(
  expense: ExpenseInput,
  rates: readonly RateInput[],
  priorUsageInYearAgorot: number,
  providerLearnedRateAgorot?: number | null,
  ctx: ExpectedContext = {},
): ExpectedRefundResult {
  const table = ctx.vatTable ?? VAT_TABLE;
  const paid = Math.max(0, Math.round(expense.amountPaidAgorot));
  const units = Math.max(1, Math.round(expense.units || 1));
  const matching = selectRates(rates, expense.serviceDate, expense.subcategory);

  const annualCandidates = matching.filter((r) => r.unit === "per_year" && r.amountAgorot !== null);
  const unitCandidates = matching.filter((r) => r.unit !== "per_year" && r.amountAgorot !== null);
  const annualPick = pickLatest(annualCandidates);
  const unitPick = pickLatest(unitCandidates);
  const learned = providerLearnedRateAgorot != null && providerLearnedRateAgorot > 0 ? providerLearnedRateAgorot : null;

  if (unitPick.ambiguous || annualPick.ambiguous) {
    return unknown(expense, "יש כמה תעריפים רשמיים אפשריים לשירות הזה. כדאי לבחור את סוג המטפל או הסיווג.");
  }
  if (!unitPick.rate && !annualPick.rate && learned === null) {
    const any = rates.some((r) => rateIsValidOn(r, expense.serviceDate));
    return unknown(
      expense,
      any
        ? "לא פורסם באתר הרשמי תעריף שמתאים לסוג השירות הזה, ולכן אי אפשר לחשב החזר צפוי."
        : "לא פורסם באתר הרשמי תעריף לתאריך השירות, ולכן אי אפשר לחשב החזר צפוי.",
    );
  }

  const bd = emptyBreakdown(expense);

  // ---- quota ----
  let effectiveUnits = units;
  let overQuota = false;
  const q = ctx.quotaRemainingUnits;
  if (q != null) {
    if (q <= 0) {
      return {
        amountAgorot: 0,
        status: "over_quota",
        explanationHe: "מכסת המפגשים שאושרה כבר נוצלה, ולכן לא צפוי החזר על הקבלה הזו. אפשר לבקש הרחבה של האישור.",
        breakdown: { ...bd, effectiveUnits: 0, selfParticipationAgorot: paid },
      };
    }
    if (units > q) {
      effectiveUnits = q;
      overQuota = true;
    }
  }
  const paidShare = effectiveUnits === units ? paid : Math.round((paid * effectiveUnits) / units);

  // ---- per-unit / total rate ----
  let rateTotal: number | null = null;
  const parts: string[] = [];
  if (learned !== null) {
    rateTotal = learned * effectiveUnits;
    bd.basis = "learned";
    bd.unitRateAgorot = learned;
    bd.unitRateEffectiveAgorot = learned;
    bd.rateUnit = unitPick.rate?.unit ?? "per_session";
    parts.push(`תעריף נלמד ${formatAgorot(learned)} ${perUnitPhrase(bd.rateUnit)} × ${effectiveUnits} ${unitPhrase(bd.rateUnit, effectiveUnits)} = ${formatAgorot(rateTotal)}`);
  } else if (unitPick.rate) {
    const r = unitPick.rate;
    const amount = r.amountAgorot as number;
    bd.rateId = r.id ?? null;
    bd.rateLabelHe = r.labelHe;
    bd.rateUnit = r.unit;
    bd.unitRateAgorot = amount;
    if (r.unit === "percent") {
      rateTotal = Math.round((paidShare * amount) / 10_000);
      bd.basis = "percent";
      bd.unitRateEffectiveAgorot = null;
      parts.push(`${amount / 100}% מהסכום ששולם = ${formatAgorot(rateTotal)}`);
    } else {
      let eff = amount;
      if (r.vat === "excluded" && expense.providerChargesVat) {
        eff = addVat(amount, expense.serviceDate, table);
        bd.vatApplied = true;
        bd.vatRateBp = vatRateBpOn(expense.serviceDate, table);
      } else if (r.vat === "unknown") {
        bd.vatUnknown = true;
      }
      bd.basis = "rate";
      bd.unitRateEffectiveAgorot = eff;
      if (r.unit === "one_time") {
        rateTotal = eff;
        parts.push(`תקרה חד-פעמית ${formatAgorot(eff)}`);
      } else {
        rateTotal = eff * effectiveUnits;
        parts.push(`תעריף ${formatAgorot(eff)} ${perUnitPhrase(r.unit)} × ${effectiveUnits} ${unitPhrase(r.unit, effectiveUnits)} = ${formatAgorot(rateTotal)}`);
      }
      if (bd.vatApplied) parts.push(`כולל מע"מ ${bd.vatRateBp! / 100}% כי הספק גובה מע"מ`);
    }
  }
  bd.effectiveUnits = effectiveUnits;

  let candidate = rateTotal === null ? paidShare : Math.min(paidShare, rateTotal);
  bd.beforeAnnualCapAgorot = candidate;
  if (rateTotal === null) parts.push("אין תעריף ליחידה, ולכן החזר עד הסכום ששולם ובכפוף לתקרה השנתית");

  // ---- annual cap ----
  let overCap = false;
  if (annualPick.rate) {
    const cap = annualPick.rate.amountAgorot as number;
    const remaining = Math.max(0, cap - Math.max(0, priorUsageInYearAgorot));
    bd.annualCapAgorot = cap;
    bd.annualRemainingBeforeAgorot = remaining;
    bd.annualRateId = annualPick.rate.id ?? null;
    if (remaining < candidate) {
      candidate = remaining;
      overCap = true;
      parts.push(
        remaining === 0
          ? `התקרה השנתית ${formatAgorot(cap)} כבר נוצלה ב-${yearOf(expense.serviceDate)}`
          : `מוגבל ליתרת התקרה השנתית: ${formatAgorot(remaining)} מתוך ${formatAgorot(cap)}`,
      );
    } else {
      parts.push(`בתוך התקרה השנתית ${formatAgorot(cap)} (נותרו ${formatAgorot(remaining)} לפני הקבלה)`);
    }
  }

  if (overQuota) parts.push(`רק ${effectiveUnits} מתוך ${units} מפגשים בתוך מכסת האישור`);
  if (rateTotal !== null && paidShare <= rateTotal && !overCap) parts.push("הסכום ששולם נמוך מהתקרה, ולכן מוחזר מלוא הסכום");

  bd.selfParticipationAgorot = Math.max(0, paid - candidate);
  const status: ExpectedStatus = overQuota ? "over_quota" : overCap ? "over_cap" : "known";
  return {
    amountAgorot: candidate,
    status,
    explanationHe: `${parts.join(". ")}. החזר צפוי: ${formatAgorot(candidate)}.`,
    breakdown: bd,
  };
}
