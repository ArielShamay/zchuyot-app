import { yearOf, type IsoDate } from "./dates";
import { IN_TRANSIT_STATUSES } from "./claim-state-machine";
import type { ClaimStatus } from "./types";

/** Pure dashboard aggregation (the DAL fetches rows, this module decides what they mean). */

export type PaymentRow = { receivedOn: IsoDate; amountAgorot: number; allocatedAgorot: number };
export type ClaimRow = {
  id: string;
  status: ClaimStatus;
  /** calendar year the claim belongs to (year of its earliest expense, else submission/creation) */
  year: number;
  requestedAgorot: number;
  expectedAgorot: number | null;
  receivedAgorot: number;
  gapReason: string | null;
};
export type ExpenseRow = {
  serviceDate: IsoDate;
  status: "pending_submission" | "in_claim" | "not_for_submission" | "rejected";
  amountPaidAgorot: number;
  expectedRefundAgorot: number | null;
  providerId?: string;
  familyMemberId?: string;
};

export type YearSummary = {
  year: number;
  /** money received in the year (all payments) */
  receivedAgorot: number;
  /** received but not yet allocated to any claim / grant ("כסף שנכנס ולא זוהה") */
  unidentifiedAgorot: number;
  /** expected - received for open claims */
  inTransitAgorot: number;
  inTransitUnknownCount: number;
  /** expected refund of expenses not yet in a claim */
  notSubmittedAgorot: number;
  notSubmittedUnknownCount: number;
  /** paid - expected over refundable expenses (explained by rate caps) */
  selfParticipationAgorot: number;
  /** shortfall on finished claims with no explained reason */
  unexplainedGapAgorot: number;
  unexplainedGapCount: number;
};

const COUNTED_EXPENSE: readonly ExpenseRow["status"][] = ["pending_submission", "in_claim"];

export function summarizeYear(year: number, payments: PaymentRow[], claims: ClaimRow[], expenses: ExpenseRow[]): YearSummary {
  const s: YearSummary = {
    year,
    receivedAgorot: 0,
    unidentifiedAgorot: 0,
    inTransitAgorot: 0,
    inTransitUnknownCount: 0,
    notSubmittedAgorot: 0,
    notSubmittedUnknownCount: 0,
    selfParticipationAgorot: 0,
    unexplainedGapAgorot: 0,
    unexplainedGapCount: 0,
  };
  for (const p of payments) {
    if (yearOf(p.receivedOn) !== year) continue;
    s.receivedAgorot += p.amountAgorot;
    s.unidentifiedAgorot += Math.max(0, p.amountAgorot - p.allocatedAgorot);
  }
  for (const c of claims) {
    if (c.year !== year) continue;
    if (IN_TRANSIT_STATUSES.includes(c.status)) {
      if (c.expectedAgorot === null) s.inTransitUnknownCount += 1;
      else s.inTransitAgorot += Math.max(0, c.expectedAgorot - c.receivedAgorot);
    }
    if (["partially_paid", "paid", "closed"].includes(c.status) && c.expectedAgorot !== null) {
      const shortfall = c.expectedAgorot - c.receivedAgorot;
      if (shortfall > 0 && (c.gapReason === null || c.gapReason === "unknown")) {
        s.unexplainedGapAgorot += shortfall;
        s.unexplainedGapCount += 1;
      }
    }
  }
  for (const e of expenses) {
    if (yearOf(e.serviceDate) !== year || !COUNTED_EXPENSE.includes(e.status)) continue;
    if (e.status === "pending_submission") {
      if (e.expectedRefundAgorot === null) s.notSubmittedUnknownCount += 1;
      else s.notSubmittedAgorot += e.expectedRefundAgorot;
    }
    if (e.expectedRefundAgorot !== null) s.selfParticipationAgorot += Math.max(0, e.amountPaidAgorot - e.expectedRefundAgorot);
  }
  return s;
}

export type GroupSummary = {
  key: string;
  count: number;
  paidAgorot: number;
  expectedAgorot: number;
  unknownCount: number;
  selfParticipationAgorot: number;
};

/** Group refundable expenses of a year by provider / beneficiary (or any key). */
export function groupExpenses(year: number, expenses: ExpenseRow[], keyOf: (e: ExpenseRow) => string | undefined): GroupSummary[] {
  const map = new Map<string, GroupSummary>();
  for (const e of expenses) {
    if (yearOf(e.serviceDate) !== year || !COUNTED_EXPENSE.includes(e.status)) continue;
    const key = keyOf(e) ?? "unknown";
    const g = map.get(key) ?? { key, count: 0, paidAgorot: 0, expectedAgorot: 0, unknownCount: 0, selfParticipationAgorot: 0 };
    g.count += 1;
    g.paidAgorot += e.amountPaidAgorot;
    if (e.expectedRefundAgorot === null) g.unknownCount += 1;
    else {
      g.expectedAgorot += e.expectedRefundAgorot;
      g.selfParticipationAgorot += Math.max(0, e.amountPaidAgorot - e.expectedRefundAgorot);
    }
    map.set(key, g);
  }
  return [...map.values()].sort((a, b) => b.paidAgorot - a.paidAgorot || a.key.localeCompare(b.key));
}

export type CapUtilization = { key: string; capAgorot: number; usedAgorot: number; remainingAgorot: number; pct: number };

export function capUtilization(key: string, capAgorot: number, usedAgorot: number): CapUtilization {
  const used = Math.max(0, usedAgorot);
  return {
    key,
    capAgorot,
    usedAgorot: used,
    remainingAgorot: Math.max(0, capAgorot - used),
    pct: capAgorot > 0 ? Math.min(100, Math.round((used * 100) / capAgorot)) : 0,
  };
}
