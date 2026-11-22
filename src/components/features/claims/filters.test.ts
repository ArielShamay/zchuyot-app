import { describe, expect, it } from "vitest";
import { isUnexplainedGap, matchesClaimFilters, parseClaimFilters } from "./filters";

const claim = (o: Partial<Parameters<typeof isUnexplainedGap>[0]> = {}) => ({ status: "closed", expectedAgorot: 10_000, receivedAgorot: 6_000, gapReason: null, ...o });

describe("claims deep-link filters", () => {
  it("parses status lists, the in_transit alias and ignores junk", () => {
    expect(parseClaimFilters({ status: "rejected,paid" }).statuses).toEqual(["rejected", "paid"]);
    expect(parseClaimFilters({ status: "in_transit" }).statuses).toContain("submitted");
    expect(parseClaimFilters({ status: "nope" }).statuses).toBeNull();
    expect(parseClaimFilters({ gap: "unexplained" }).unexplainedGap).toBe(true);
    expect(parseClaimFilters({ gap: "x" }).unexplainedGap).toBe(false);
  });
  it("unexplained gap = shortfall on finished claims without an explained reason", () => {
    const f = parseClaimFilters({ gap: "unexplained" });
    expect(matchesClaimFilters(claim(), f)).toBe(true);
    expect(matchesClaimFilters(claim({ gapReason: "rate_cap" }), f)).toBe(false);
    expect(matchesClaimFilters(claim({ receivedAgorot: 10_000 }), f)).toBe(false);
    expect(matchesClaimFilters(claim({ status: "submitted" }), f)).toBe(false);
  });
});
