import { describe, expect, it } from "vitest";
import { expectedRefund, rateIsValidOn, selectRates } from "./expected-refund";
import type { RateInput } from "./types";
import { addVat, vatRateBpOn } from "./vat";

// All amounts below are synthetic test fixtures (agorot), never official figures.
const rate = (over: Partial<RateInput>): RateInput => ({
  labelHe: "תעריף בדיקה",
  amountAgorot: 30_000,
  unit: "per_session",
  vat: "included",
  subcategory: null,
  validFrom: null,
  validTo: null,
  ...over,
});

const exp = (over = {}) => ({ serviceDate: "2025-03-10", units: 4, amountPaidAgorot: 200_000, ...over });

describe("vat table", () => {
  it("17% until 2024-12-31 and 18% from 2025-01-01", () => {
    expect(vatRateBpOn("2024-12-31")).toBe(1700);
    expect(vatRateBpOn("2025-01-01")).toBe(1800);
    expect(vatRateBpOn("2010-01-01")).toBe(1700);
    expect(addVat(10_000, "2024-06-01")).toBe(11_700);
    expect(addVat(10_000, "2025-06-01")).toBe(11_800);
  });
});

describe("rate selection", () => {
  it("respects validity window by service date", () => {
    const r = rate({ validFrom: "2025-01-01", validTo: "2025-12-31" });
    expect(rateIsValidOn(r, "2024-12-31")).toBe(false);
    expect(rateIsValidOn(r, "2025-01-01")).toBe(true);
    expect(rateIsValidOn(r, "2025-12-31")).toBe(true);
    expect(rateIsValidOn(r, "2026-01-01")).toBe(false);
    expect(rateIsValidOn(rate({}), "1999-01-01")).toBe(true);
  });
  it("prefers exact subcategory, falls back to generic, ignores other subcategories", () => {
    const generic = rate({ labelHe: "g" });
    const psy = rate({ labelHe: "p", subcategory: "פסיכולוג" });
    const soc = rate({ labelHe: "s", subcategory: "עובד סוציאלי" });
    expect(selectRates([generic, psy, soc], "2025-01-01", " פסיכולוג ").map((r) => r.labelHe)).toEqual(["p"]);
    expect(selectRates([generic, psy, soc], "2025-01-01", "אחר").map((r) => r.labelHe)).toEqual(["g"]);
    expect(selectRates([generic, psy, soc], "2025-01-01").map((r) => r.labelHe)).toEqual(["g"]);
    expect(selectRates([psy, soc], "2025-01-01")).toEqual([]);
  });
});

describe("expectedRefund", () => {
  it("returns unknown (null, never 0) when there are no rates", () => {
    const r = expectedRefund(exp(), [], 0);
    expect(r.amountAgorot).toBeNull();
    expect(r.status).toBe("unknown");
    expect(r.explanationHe).toContain("לא פורסם באתר הרשמי");
  });

  it("unknown when rates exist but none match the date or subcategory", () => {
    const r1 = expectedRefund(exp(), [rate({ validFrom: "2026-01-01" })], 0);
    expect(r1.status).toBe("unknown");
    expect(r1.explanationHe).toContain("לתאריך השירות");
    const r2 = expectedRefund(exp(), [rate({ subcategory: "פסיכולוג" })], 0);
    expect(r2.status).toBe("unknown");
    expect(r2.explanationHe).toContain("סוג השירות");
  });

  it("unknown when the only rate has a null amount", () => {
    const r = expectedRefund(exp(), [rate({ amountAgorot: null })], 0);
    expect(r.amountAgorot).toBeNull();
    expect(r.status).toBe("unknown");
  });

  it("ambiguous rates (same validity, different amounts) -> unknown", () => {
    const r = expectedRefund(exp(), [rate({ amountAgorot: 100 }), rate({ amountAgorot: 200 })], 0);
    expect(r.status).toBe("unknown");
    expect(r.explanationHe).toContain("כמה תעריפים");
    const a = expectedRefund(exp(), [rate({ unit: "per_year", amountAgorot: 100 }), rate({ unit: "per_year", amountAgorot: 200 })], 0);
    expect(a.status).toBe("unknown");
  });

  it("identical duplicate rates are not ambiguous; latest validFrom wins", () => {
    const dup = expectedRefund(exp(), [rate({}), rate({})], 0);
    expect(dup.status).toBe("known");
    const latest = expectedRefund(
      exp(),
      [rate({ amountAgorot: 10_000, validFrom: "2025-01-01" }), rate({ amountAgorot: 20_000, validFrom: "2025-03-01" }), rate({ amountAgorot: 5_000 })],
      0,
    );
    expect(latest.amountAgorot).toBe(80_000);
  });

  it("min(paid, rate x units): rate cap binds", () => {
    const r = expectedRefund(exp(), [rate({ amountAgorot: 30_000 })], 0);
    expect(r.amountAgorot).toBe(120_000);
    expect(r.status).toBe("known");
    expect(r.breakdown.selfParticipationAgorot).toBe(80_000);
    expect(r.breakdown.basis).toBe("rate");
    expect(r.explanationHe).toContain("4 מפגשים");
  });

  it("min(paid, rate x units): paid binds", () => {
    const r = expectedRefund(exp({ amountPaidAgorot: 50_000 }), [rate({ amountAgorot: 30_000 })], 0);
    expect(r.amountAgorot).toBe(50_000);
    expect(r.explanationHe).toContain("מלוא הסכום");
    expect(r.breakdown.selfParticipationAgorot).toBe(0);
  });

  it("monthly cap x months", () => {
    const r = expectedRefund(
      exp({ units: 3, amountPaidAgorot: 400_000 }),
      [rate({ unit: "per_month", amountAgorot: 100_000 })],
      0,
    );
    expect(r.amountAgorot).toBe(300_000);
    expect(r.explanationHe).toContain("3 חודשים");
  });

  it("singular unit wording and other unit labels", () => {
    const one = expectedRefund(exp({ units: 1 }), [rate({ unit: "per_hour" })], 0);
    expect(one.explanationHe).toContain("1 שעה");
    const night = expectedRefund(exp({ units: 2 }), [rate({ unit: "per_night" })], 0);
    expect(night.explanationHe).toContain("לילות");
  });

  it("one_time rate is a flat cap regardless of units", () => {
    const r = expectedRefund(exp({ units: 5, amountPaidAgorot: 900_000 }), [rate({ unit: "one_time", amountAgorot: 300_000 })], 0);
    expect(r.amountAgorot).toBe(300_000);
    expect(r.explanationHe).toContain("חד-פעמית");
  });

  it("percent rate (basis points) applies to the paid amount", () => {
    const r = expectedRefund(exp({ amountPaidAgorot: 100_000 }), [rate({ unit: "percent", amountAgorot: 7_500 })], 0);
    expect(r.amountAgorot).toBe(75_000);
    expect(r.breakdown.basis).toBe("percent");
    expect(r.explanationHe).toContain("75%");
  });

  it("annual cap only (no unit rate): min(paid, remaining)", () => {
    const cap = rate({ unit: "per_year", amountAgorot: 170_718 });
    const first = expectedRefund(exp({ amountPaidAgorot: 300_000 }), [cap], 0);
    expect(first.amountAgorot).toBe(170_718);
    expect(first.status).toBe("over_cap");
    expect(first.explanationHe).toContain("אין תעריף ליחידה");
    const within = expectedRefund(exp({ amountPaidAgorot: 100_000 }), [cap], 0);
    expect(within.status).toBe("known");
    expect(within.amountAgorot).toBe(100_000);
    expect(within.explanationHe).toContain("בתוך התקרה השנתית");
  });

  it("annual cap partially remaining and fully used", () => {
    const rates = [rate({ amountAgorot: 50_000 }), rate({ unit: "per_year", amountAgorot: 150_000 })];
    const part = expectedRefund(exp(), rates, 100_000);
    expect(part.amountAgorot).toBe(50_000);
    expect(part.status).toBe("over_cap");
    expect(part.explanationHe).toContain("יתרת התקרה");
    const none = expectedRefund(exp(), rates, 150_000);
    expect(none.amountAgorot).toBe(0);
    expect(none.status).toBe("over_cap");
    expect(none.explanationHe).toContain("כבר נוצלה");
    const over = expectedRefund(exp(), rates, 999_999);
    expect(over.amountAgorot).toBe(0);
  });

  it("annual cap with null amount is ignored", () => {
    const r = expectedRefund(exp(), [rate({ amountAgorot: 30_000 }), rate({ unit: "per_year", amountAgorot: null })], 0);
    expect(r.status).toBe("known");
    expect(r.breakdown.annualCapAgorot).toBeNull();
  });

  it("adds VAT to a VAT-exclusive rate when the provider charges VAT (by service date)", () => {
    const ex = rate({ amountAgorot: 30_000, vat: "excluded" });
    const y24 = expectedRefund(exp({ serviceDate: "2024-12-31", providerChargesVat: true, amountPaidAgorot: 900_000 }), [ex], 0);
    expect(y24.breakdown.unitRateEffectiveAgorot).toBe(35_100);
    expect(y24.amountAgorot).toBe(140_400);
    expect(y24.breakdown.vatRateBp).toBe(1700);
    const y25 = expectedRefund(exp({ serviceDate: "2025-01-01", providerChargesVat: true, amountPaidAgorot: 900_000 }), [ex], 0);
    expect(y25.breakdown.unitRateEffectiveAgorot).toBe(35_400);
    expect(y25.explanationHe).toContain('מע"מ 18%');
    const noVat = expectedRefund(exp({ providerChargesVat: false, amountPaidAgorot: 900_000 }), [ex], 0);
    expect(noVat.breakdown.unitRateEffectiveAgorot).toBe(30_000);
    expect(noVat.breakdown.vatApplied).toBe(false);
  });

  it("flags unknown VAT treatment without changing the rate", () => {
    const r = expectedRefund(exp({ providerChargesVat: true }), [rate({ vat: "unknown" })], 0);
    expect(r.breakdown.vatUnknown).toBe(true);
    expect(r.breakdown.unitRateEffectiveAgorot).toBe(30_000);
  });

  it("learned rate replaces the official per-unit rate", () => {
    const r = expectedRefund(exp({ units: 16, amountPaidAgorot: 880_000 }), [rate({ amountAgorot: 50_000 })], 0, 38_700);
    expect(r.amountAgorot).toBe(619_200);
    expect(r.breakdown.basis).toBe("learned");
    expect(r.explanationHe).toContain("תעריף נלמד");
    expect(r.breakdown.selfParticipationAgorot).toBe(260_800);
  });

  it("learned rate works without any official rate", () => {
    const r = expectedRefund(exp({ units: 2, amountPaidAgorot: 100_000 }), [], 0, 38_100);
    expect(r.status).toBe("known");
    expect(r.amountAgorot).toBe(76_200);
  });

  it("ignores a non-positive learned rate", () => {
    expect(expectedRefund(exp(), [], 0, 0).status).toBe("unknown");
    expect(expectedRefund(exp(), [], 0, null).status).toBe("unknown");
  });

  it("learned rate is still bounded by paid and by the annual cap", () => {
    const r = expectedRefund(exp({ units: 2, amountPaidAgorot: 10_000 }), [], 0, 38_100);
    expect(r.amountAgorot).toBe(10_000);
    const c = expectedRefund(exp({ units: 2, amountPaidAgorot: 200_000 }), [rate({ unit: "per_year", amountAgorot: 50_000 })], 0, 38_100);
    expect(c.amountAgorot).toBe(50_000);
    expect(c.status).toBe("over_cap");
  });

  it("quota: units beyond the approved quota are not refunded", () => {
    const rates = [rate({ amountAgorot: 30_000 })];
    const zero = expectedRefund(exp(), rates, 0, null, { quotaRemainingUnits: 0 });
    expect(zero.amountAgorot).toBe(0);
    expect(zero.status).toBe("over_quota");
    expect(zero.explanationHe).toContain("הרחבה");
    const part = expectedRefund(exp(), rates, 0, null, { quotaRemainingUnits: 3 });
    expect(part.status).toBe("over_quota");
    expect(part.amountAgorot).toBe(90_000);
    expect(part.breakdown.effectiveUnits).toBe(3);
    expect(part.explanationHe).toContain("3 מתוך 4");
    const proportional = expectedRefund(exp({ amountPaidAgorot: 40_000 }), rates, 0, null, { quotaRemainingUnits: 2 });
    expect(proportional.amountAgorot).toBe(20_000);
    const enough = expectedRefund(exp(), rates, 0, null, { quotaRemainingUnits: 10 });
    expect(enough.status).toBe("known");
    const none = expectedRefund(exp(), rates, 0, null, { quotaRemainingUnits: null });
    expect(none.status).toBe("known");
  });

  it("normalises weird inputs (units < 1, negative paid)", () => {
    const r = expectedRefund(exp({ units: 0, amountPaidAgorot: -5 }), [rate({})], 0);
    expect(r.amountAgorot).toBe(0);
    expect(r.breakdown.units).toBe(1);
  });

  it("uses custom vat table", () => {
    const r = expectedRefund(
      exp({ providerChargesVat: true, amountPaidAgorot: 900_000 }),
      [rate({ vat: "excluded", amountAgorot: 10_000 })],
      0,
      null,
      { vatTable: [{ from: "2000-01-01", rateBp: 2000 }] },
    );
    expect(r.breakdown.unitRateEffectiveAgorot).toBe(12_000);
  });
});
