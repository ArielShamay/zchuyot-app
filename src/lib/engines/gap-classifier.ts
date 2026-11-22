import { daysBetween, type IsoDate } from "./dates";
import { formatAgorot } from "./format";
import type { ClaimStatus, ExpectedStatus, GapReason } from "./types";

export type GapExpense = {
  amountPaidAgorot: number;
  expectedRefundAgorot: number | null;
  expectedStatus: ExpectedStatus;
};

export type GapInput = {
  status: ClaimStatus;
  requestedAgorot: number;
  /** null = unknown */
  expectedAgorot: number | null;
  receivedAgorot: number;
  expenses: GapExpense[];
  /** date of the last payment, or the submission date when nothing was received yet */
  lastActivityOn?: IsoDate | null;
  today: IsoDate;
  /** provider learned rate differs a lot from the official rate (possible wrong classification) */
  providerRateSuspect?: boolean;
  /** claim is waiting for a document / a re-submission */
  missingDocument?: boolean;
};

export type GapResult = {
  /** requested - expected: the user's own participation (explained by rate caps). null if expected unknown */
  selfParticipationAgorot: number | null;
  /** expected - received when positive, else 0. null if expected unknown */
  shortfallAgorot: number | null;
  reason: GapReason | null;
  /** counted in "unexplained gap" on the dashboard */
  explained: boolean;
  explanationHe: string;
  actionHe: string | null;
};

/** Days after which a still-missing remainder is no longer considered "just in transit". */
export const IN_TRANSIT_GRACE_DAYS = 60;

export function classifyGap(i: GapInput): GapResult {
  if (i.expectedAgorot === null) {
    return {
      selfParticipationAgorot: null,
      shortfallAgorot: null,
      reason: "unknown",
      explained: false,
      explanationHe: "החזר צפוי עדיין לא ידוע, ולכן אי אפשר לקבוע אם יש פער.",
      actionHe: "לבדוק את התעריף הרשמי או לברר מול המוקד",
    };
  }
  const selfParticipation = Math.max(0, i.requestedAgorot - i.expectedAgorot);
  const shortfall = Math.max(0, i.expectedAgorot - i.receivedAgorot);

  if (shortfall === 0) {
    if (selfParticipation > 0 && i.receivedAgorot > 0) {
      return {
        selfParticipationAgorot: selfParticipation,
        shortfallAgorot: 0,
        reason: "rate_cap",
        explained: true,
        explanationHe: `התקבל הסכום הצפוי. ${formatAgorot(selfParticipation)} הם השתתפות עצמית בגלל תקרת התעריף.`,
        actionHe: null,
      };
    }
    return {
      selfParticipationAgorot: selfParticipation,
      shortfallAgorot: 0,
      reason: null,
      explained: true,
      explanationHe: i.receivedAgorot > 0 ? "התקבל הסכום הצפוי." : "אין פער.",
      actionHe: null,
    };
  }

  const base = { selfParticipationAgorot: selfParticipation, shortfallAgorot: shortfall };
  if (i.expenses.some((e) => e.expectedStatus === "over_quota")) {
    return { ...base, reason: "over_quota", explained: true, explanationHe: "חלק מהמפגשים היו מעבר למכסה שאושרה.", actionHe: "לבקש הרחבת התחייבות" };
  }
  if (i.expenses.some((e) => e.expectedStatus === "over_cap")) {
    return { ...base, reason: "annual_cap", explained: true, explanationHe: "התקרה השנתית נוצלה.", actionHe: null };
  }
  if (i.missingDocument || i.status === "needs_completion") {
    return { ...base, reason: "missing_document", explained: true, explanationHe: "האגף ביקש השלמה, וחלק מהסכום ממתין למסמך.", actionHe: "להשלים את המסמך שחסר או להגיש שוב" };
  }
  const idleDays = i.lastActivityOn ? daysBetween(i.lastActivityOn, i.today) : 0;
  const stillMoving = ["submitted", "in_review", "approved", "partially_paid", "appealed"].includes(i.status);
  if (stillMoving && idleDays <= IN_TRANSIT_GRACE_DAYS) {
    return {
      ...base,
      reason: "in_transit",
      explained: true,
      explanationHe: i.receivedAgorot > 0 ? "חלק מהסכום עוד בדרך, כנראה בתלוש הבא." : "הסכום עוד בדרך.",
      actionHe: "להמתין לתלוש הבא",
    };
  }
  if (i.providerRateSuspect) {
    return { ...base, reason: "wrong_classification", explained: false, explanationHe: "ייתכן שהספק מסווג לא נכון מול הקטלוג הרשמי.", actionHe: "לברר מול המוקד את סיווג המטפל" };
  }
  return {
    ...base,
    reason: "unknown",
    explained: false,
    explanationHe: `נשאר פער של ${formatAgorot(shortfall)} שאין לו הסבר כרגע.`,
    actionHe: "לפתוח בירור מול המוקד",
  };
}

// ---------------- learned rate ----------------

export type RateObservation = {
  /** ISO date of the payment / service */
  on: IsoDate;
  units: number;
  receivedAgorot: number;
};

export type LearnedRateSuggestion = {
  suggestedRateAgorot: number;
  observations: number;
  /** official per-unit rate differs by more than the threshold */
  catalogMismatch: boolean;
  messageHe: string;
};

export const LEARNED_MIN_OBSERVATIONS = 2;
export const LEARNED_TOLERANCE_BP = 100; // 1%
export const CATALOG_MISMATCH_BP = 1500; // 15%

/**
 * After >= 2 consistent per-unit payments from the same provider, suggest a learned rate.
 * Looks at the most recent observation and counts the consecutive previous ones within tolerance.
 */
export function suggestLearnedRate(
  providerName: string,
  observations: readonly RateObservation[],
  opts: { currentLearnedAgorot?: number | null; catalogUnitRateAgorot?: number | null } = {},
): LearnedRateSuggestion | null {
  const perUnit = observations
    .filter((o) => o.units > 0 && o.receivedAgorot > 0)
    .map((o) => ({ on: o.on, rate: Math.round(o.receivedAgorot / o.units) }))
    .sort((a, b) => b.on.localeCompare(a.on));
  if (perUnit.length < LEARNED_MIN_OBSERVATIONS) return null;
  const latest = perUnit[0].rate;
  const run = [perUnit[0]];
  for (const o of perUnit.slice(1)) {
    if (Math.abs(o.rate - latest) * 10_000 <= latest * LEARNED_TOLERANCE_BP) run.push(o);
    else break;
  }
  if (run.length < LEARNED_MIN_OBSERVATIONS) return null;
  const suggested = Math.round(run.reduce((s, o) => s + o.rate, 0) / run.length);
  if (opts.currentLearnedAgorot != null && Math.abs(opts.currentLearnedAgorot - suggested) * 10_000 <= suggested * LEARNED_TOLERANCE_BP) {
    return null;
  }
  const cat = opts.catalogUnitRateAgorot ?? null;
  const catalogMismatch = cat !== null && cat > 0 && (Math.abs(cat - suggested) * 10_000) / cat > CATALOG_MISMATCH_BP;
  return {
    suggestedRateAgorot: suggested,
    observations: run.length,
    catalogMismatch,
    messageHe: `נראה שהאגף מחזיר על ${providerName} ${formatAgorot(suggested)} ליחידה. לעדכן את הצפי?${
      catalogMismatch ? " ההפרש מהתעריף הרשמי גדול, ייתכן שהספק מסווג לא נכון." : ""
    }`,
  };
}
