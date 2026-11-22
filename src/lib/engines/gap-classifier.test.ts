import { describe, expect, it } from "vitest";
import { classifyGap, suggestLearnedRate, type GapInput } from "./gap-classifier";

const base: GapInput = {
  status: "partially_paid",
  requestedAgorot: 100_000,
  expectedAgorot: 80_000,
  receivedAgorot: 50_000,
  expenses: [{ amountPaidAgorot: 100_000, expectedRefundAgorot: 80_000, expectedStatus: "known" }],
  lastActivityOn: "2026-11-01",
  today: "2026-11-18",
};

describe("classifyGap", () => {
  it("unknown expected -> unknown, not explained", () => {
    const r = classifyGap({ ...base, expectedAgorot: null });
    expect(r.reason).toBe("unknown");
    expect(r.explained).toBe(false);
    expect(r.shortfallAgorot).toBeNull();
    expect(r.selfParticipationAgorot).toBeNull();
  });
  it("received == expected with own participation -> rate_cap (explained)", () => {
    const r = classifyGap({ ...base, receivedAgorot: 80_000 });
    expect(r.reason).toBe("rate_cap");
    expect(r.explained).toBe(true);
    expect(r.selfParticipationAgorot).toBe(20_000);
    expect(r.explanationHe).toContain("השתתפות עצמית");
  });
  it("no gap at all", () => {
    const paid = classifyGap({ ...base, requestedAgorot: 80_000, receivedAgorot: 80_000 });
    expect(paid.reason).toBeNull();
    expect(paid.explanationHe).toContain("התקבל");
    const nothing = classifyGap({ ...base, requestedAgorot: 0, expectedAgorot: 0, receivedAgorot: 0 });
    expect(nothing.explanationHe).toBe("אין פער.");
  });
  it("over quota beats over cap", () => {
    const r = classifyGap({
      ...base,
      expenses: [
        { amountPaidAgorot: 1, expectedRefundAgorot: 0, expectedStatus: "over_quota" },
        { amountPaidAgorot: 1, expectedRefundAgorot: 0, expectedStatus: "over_cap" },
      ],
    });
    expect(r.reason).toBe("over_quota");
    expect(r.actionHe).toContain("הרחבת");
  });
  it("annual cap", () => {
    const r = classifyGap({ ...base, expenses: [{ amountPaidAgorot: 1, expectedRefundAgorot: 0, expectedStatus: "over_cap" }] });
    expect(r.reason).toBe("annual_cap");
  });
  it("missing document by flag or by status", () => {
    expect(classifyGap({ ...base, missingDocument: true }).reason).toBe("missing_document");
    expect(classifyGap({ ...base, status: "needs_completion" }).reason).toBe("missing_document");
  });
  it("in transit while the claim is moving and recent", () => {
    const partial = classifyGap(base);
    expect(partial.reason).toBe("in_transit");
    expect(partial.explanationHe).toContain("חלק מהסכום");
    const none = classifyGap({ ...base, status: "approved", receivedAgorot: 0 });
    expect(none.explanationHe).toBe("הסכום עוד בדרך.");
    const noDate = classifyGap({ ...base, lastActivityOn: null });
    expect(noDate.reason).toBe("in_transit");
  });
  it("after the grace period: wrong classification when suspected, else unknown", () => {
    const old = { ...base, lastActivityOn: "2026-05-01" };
    expect(classifyGap({ ...old, providerRateSuspect: true }).reason).toBe("wrong_classification");
    const u = classifyGap(old);
    expect(u.reason).toBe("unknown");
    expect(u.explained).toBe(false);
    expect(u.explanationHe).toContain("300");
  });
  it("closed claims are not 'in transit'", () => {
    expect(classifyGap({ ...base, status: "closed" }).reason).toBe("unknown");
  });
});

describe("suggestLearnedRate", () => {
  const obs = (on: string, units: number, received: number) => ({ on, units, receivedAgorot: received });
  it("needs at least two observations", () => {
    expect(suggestLearnedRate("אלי", [])).toBeNull();
    expect(suggestLearnedRate("אלי", [obs("2026-01-01", 4, 38_700 * 4)])).toBeNull();
  });
  it("suggests when two consecutive payments agree", () => {
    const s = suggestLearnedRate("אלי", [obs("2026-01-01", 4, 154_800), obs("2026-02-01", 2, 77_400)]);
    expect(s?.suggestedRateAgorot).toBe(38_700);
    expect(s?.observations).toBe(2);
    expect(s?.messageHe).toContain("אלי");
    expect(s?.catalogMismatch).toBe(false);
  });
  it("does not suggest when the latest payments disagree", () => {
    expect(suggestLearnedRate("אלי", [obs("2026-01-01", 1, 38_700), obs("2026-02-01", 1, 50_000)])).toBeNull();
  });
  it("only the latest consecutive run counts; older outliers are ignored", () => {
    const s = suggestLearnedRate("אלי", [obs("2025-06-01", 1, 99_999), obs("2026-01-01", 1, 38_700), obs("2026-02-01", 1, 38_700), obs("2026-03-01", 1, 38_700)]);
    expect(s?.observations).toBe(3);
  });
  it("ignores invalid observations", () => {
    expect(suggestLearnedRate("אלי", [obs("2026-01-01", 0, 100), obs("2026-02-01", 1, 0)])).toBeNull();
  });
  it("skips when it equals the current learned rate", () => {
    const o = [obs("2026-01-01", 1, 38_700), obs("2026-02-01", 1, 38_700)];
    expect(suggestLearnedRate("אלי", o, { currentLearnedAgorot: 38_700 })).toBeNull();
    expect(suggestLearnedRate("אלי", o, { currentLearnedAgorot: 30_000 })?.suggestedRateAgorot).toBe(38_700);
  });
  it("flags big mismatch from the catalog rate", () => {
    const o = [obs("2026-01-01", 1, 38_700), obs("2026-02-01", 1, 38_700)];
    const far = suggestLearnedRate("אלי", o, { catalogUnitRateAgorot: 60_000 });
    expect(far?.catalogMismatch).toBe(true);
    expect(far?.messageHe).toContain("מסווג");
    expect(suggestLearnedRate("אלי", o, { catalogUnitRateAgorot: 40_000 })?.catalogMismatch).toBe(false);
    expect(suggestLearnedRate("אלי", o, { catalogUnitRateAgorot: 0 })?.catalogMismatch).toBe(false);
  });
});
