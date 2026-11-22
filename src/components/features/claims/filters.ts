import { IN_TRANSIT_STATUSES } from "@/lib/engines/claim-state-machine";
import { CLAIM_STATUSES, type ClaimStatus } from "@/lib/domain-types";

/** Deep-link filters of /claims: ?status=a,b | in_transit  and  ?gap=unexplained (shared with the /money cards). */
export type ClaimFilters = { statuses: ClaimStatus[] | null; unexplainedGap: boolean };

export function parseClaimFilters(sp: { status?: string; gap?: string }): ClaimFilters {
  let statuses: ClaimStatus[] | null = null;
  if (sp.status) {
    const parts = sp.status.split(",").map((s) => s.trim());
    const found = parts.includes("in_transit")
      ? [...IN_TRANSIT_STATUSES]
      : parts.filter((s): s is ClaimStatus => (CLAIM_STATUSES as readonly string[]).includes(s));
    statuses = found.length > 0 ? found : null;
  }
  return { statuses, unexplainedGap: sp.gap === "unexplained" };
}

type FilterableClaim = { status: string; expectedAgorot: number | null; receivedAgorot: number; gapReason: string | null };

/** Same rule as the "פער לא מוסבר" card: finished claims that received less than expected, with no explained reason. */
export function isUnexplainedGap(c: FilterableClaim): boolean {
  return (
    ["partially_paid", "paid", "closed"].includes(c.status) &&
    c.expectedAgorot !== null &&
    c.expectedAgorot - c.receivedAgorot > 0 &&
    (c.gapReason === null || c.gapReason === "unknown")
  );
}

export function matchesClaimFilters(c: FilterableClaim, f: ClaimFilters): boolean {
  if (f.statuses && !f.statuses.includes(c.status as ClaimStatus)) return false;
  if (f.unexplainedGap && !isUnexplainedGap(c)) return false;
  return true;
}

export function filterSummaryHe(f: ClaimFilters, statusLabel: (s: ClaimStatus) => string): string[] {
  const out: string[] = [];
  if (f.unexplainedGap) out.push("פער לא מוסבר");
  if (f.statuses) {
    const transit = f.statuses.length === IN_TRANSIT_STATUSES.length && IN_TRANSIT_STATUSES.every((s) => f.statuses!.includes(s));
    out.push(transit ? "בדרך" : f.statuses.map(statusLabel).join(", "));
  }
  return out;
}
