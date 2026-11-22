import { formatAgorot } from "./format";
import type { ClaimStatus } from "./types";

/** Something that arrived: a payslip line or an already-entered payment. */
export type IncomingItem = {
  id: string;
  amountAgorot: number;
  /** first day of the payslip month, "YYYY-MM-01" */
  month: string | null;
  code?: string | null;
  label?: string | null;
};

export type OpenClaimCandidate = {
  id: string;
  /** e.g. provider + period, for the Hebrew reason */
  labelHe: string;
  status: ClaimStatus;
  /** null = unknown */
  expectedAgorot: number | null;
  requestedAgorot: number;
  allocatedAgorot: number;
  /** "YYYY-MM-DD" */
  submittedOn: string | null;
};

export type ExpectedGrantCandidate = {
  key: string;
  entitlementCode: string;
  nameHe: string;
  /** "YYYY-MM" */
  month: string;
  payslipCode: string | null;
  expectedAgorot: number | null;
};

export type MatchTarget =
  | { type: "claim"; id: string; amountAgorot: number }
  | { type: "grant"; id: string; entitlementCode: string; amountAgorot: number };

export type MatchSuggestion = {
  itemId: string;
  kind: "exact_claim" | "partial_claim" | "sum_of_claims" | "grant_code" | "grant_amount";
  targets: MatchTarget[];
  /** 0..1 */
  confidence: number;
  reasonHe: string;
};

const MATCHABLE: readonly ClaimStatus[] = ["submitted", "in_review", "needs_completion", "approved", "partially_paid", "appealed"];
const MAX_SUBSET_CLAIMS = 4;
const MAX_SUBSET_POOL = 14;
const MAX_SUGGESTIONS_PER_ITEM = 4;

function remaining(c: OpenClaimCandidate): number {
  const target = c.expectedAgorot ?? c.requestedAgorot;
  return Math.max(0, target - c.allocatedAgorot);
}

function monthEnd(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(last).padStart(2, "0")}`;
}

function subsetsEqualTo(pool: { c: OpenClaimCandidate; rem: number }[], target: number): { c: OpenClaimCandidate; rem: number }[][] {
  const found: { c: OpenClaimCandidate; rem: number }[][] = [];
  const rec = (start: number, chosen: { c: OpenClaimCandidate; rem: number }[], sum: number) => {
    if (found.length >= 3) return;
    if (sum === target && chosen.length >= 2) {
      found.push([...chosen]);
      return;
    }
    if (sum >= target || chosen.length >= MAX_SUBSET_CLAIMS) return;
    for (let i = start; i < pool.length; i++) rec(i + 1, [...chosen, pool[i]], sum + pool[i].rem);
  };
  rec(0, [], 0);
  return found;
}

/**
 * Ranked match suggestions for each incoming item against open claims and expected automatic grants.
 * Deterministic and explainable: exact amount > payslip code > subset sum > partial.
 */
export function matchPayments(
  items: readonly IncomingItem[],
  claims: readonly OpenClaimCandidate[],
  grants: readonly ExpectedGrantCandidate[] = [],
): MatchSuggestion[] {
  const out: MatchSuggestion[] = [];
  for (const item of items) {
    const list: MatchSuggestion[] = [];
    const month = item.month ? item.month.slice(0, 7) : null;
    const eligibleClaims = claims.filter((c) => {
      if (!MATCHABLE.includes(c.status) || remaining(c) <= 0) return false;
      if (item.month && c.submittedOn && c.submittedOn > monthEnd(item.month)) return false;
      return true;
    });

    for (const c of eligibleClaims) {
      const rem = remaining(c);
      if (item.amountAgorot === rem) {
        const knownExpected = c.expectedAgorot !== null;
        list.push({
          itemId: item.id,
          kind: "exact_claim",
          targets: [{ type: "claim", id: c.id, amountAgorot: item.amountAgorot }],
          confidence: Math.min(0.99, (knownExpected ? 0.9 : 0.8) + (["submitted", "in_review", "approved"].includes(c.status) ? 0.05 : 0)),
          reasonHe: `הסכום ${formatAgorot(item.amountAgorot)} זהה ליתרה הצפויה בבקשה "${c.labelHe}".`,
        });
      } else if (item.amountAgorot < rem) {
        list.push({
          itemId: item.id,
          kind: "partial_claim",
          targets: [{ type: "claim", id: c.id, amountAgorot: item.amountAgorot }],
          confidence: 0.3 + 0.2 * (item.amountAgorot / rem),
          reasonHe: `אפשר לשייך את ${formatAgorot(item.amountAgorot)} כתשלום חלקי לבקשה "${c.labelHe}" (נותרו ${formatAgorot(rem)}).`,
        });
      }
    }

    // subset sums of several claims (e.g. one payslip line covering a few submissions)
    const pool = eligibleClaims
      .map((c) => ({ c, rem: remaining(c) }))
      .filter((p) => p.rem < item.amountAgorot)
      .sort((a, b) => b.rem - a.rem)
      .slice(0, MAX_SUBSET_POOL);
    for (const subset of subsetsEqualTo(pool, item.amountAgorot)) {
      list.push({
        itemId: item.id,
        kind: "sum_of_claims",
        targets: subset.map((p) => ({ type: "claim" as const, id: p.c.id, amountAgorot: p.rem })),
        confidence: 0.65,
        reasonHe: `הסכום ${formatAgorot(item.amountAgorot)} שווה לסכום היתרות של ${subset.length} בקשות: ${subset.map((p) => `"${p.c.labelHe}"`).join(", ")}.`,
      });
    }

    for (const g of grants) {
      const monthMatches = month !== null && g.month === month;
      const codeMatches = g.payslipCode !== null && item.code != null && item.code === g.payslipCode;
      const amountMatches = g.expectedAgorot !== null && g.expectedAgorot === item.amountAgorot;
      const target: MatchTarget = { type: "grant", id: g.key, entitlementCode: g.entitlementCode, amountAgorot: item.amountAgorot };
      if (codeMatches) {
        list.push({
          itemId: item.id,
          kind: "grant_code",
          targets: [target],
          confidence: Math.min(0.97, 0.7 + (monthMatches ? 0.1 : 0) + (amountMatches ? 0.15 : 0)),
          reasonHe: `קוד השורה בתלוש (${item.code}) הוא הקוד של ${g.nameHe}${monthMatches ? ", והמענק צפוי בחודש הזה" : ""}.`,
        });
      } else if (monthMatches && amountMatches) {
        list.push({
          itemId: item.id,
          kind: "grant_amount",
          targets: [target],
          confidence: 0.7,
          reasonHe: `הסכום ${formatAgorot(item.amountAgorot)} זהה לסכום הצפוי של ${g.nameHe} בחודש הזה.`,
        });
      }
    }

    list.sort((a, b) => b.confidence - a.confidence || a.reasonHe.localeCompare(b.reasonHe));
    out.push(...list.slice(0, MAX_SUGGESTIONS_PER_ITEM));
  }
  return out;
}
