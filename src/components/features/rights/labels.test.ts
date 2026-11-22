import { describe, expect, it } from "vitest";
import { areaLabel, paymentModelLabel, percentText, summarizeAmount } from "./labels";

const rate = (amountAgorot: number | null, over: Partial<Parameters<typeof summarizeAmount>[0] extends readonly (infer R)[] | undefined ? R : never> = {}) => ({
  labelHe: "תעריף",
  amountAgorot,
  unit: "per_session" as const,
  vat: "unknown" as const,
  ...over,
});

describe("summarizeAmount", () => {
  const today = "2026-11-18";
  it("is unknown without rates or with unpublished amounts (never 0)", () => {
    expect(summarizeAmount(undefined, today)).toEqual({ kind: "unknown" });
    expect(summarizeAmount([rate(null)], today)).toEqual({ kind: "unknown" });
  });
  it("single amount keeps its unit", () => {
    expect(summarizeAmount([rate(12000)], today)).toEqual({ kind: "single", agorot: 12000, unit: "per_session" });
  });
  it("ignores versions that are not in force today", () => {
    const r = summarizeAmount([rate(10000, { validTo: "2025-12-31" }), rate(12000, { validFrom: "2026-01-01" })], today);
    expect(r).toEqual({ kind: "single", agorot: 12000, unit: "per_session" });
  });
  it("range for several different current rates", () => {
    const r = summarizeAmount([rate(10000), rate(15000, { unit: "per_month" })], today);
    expect(r).toEqual({ kind: "range", min: 10000, max: 15000, count: 2 });
  });
  it("percent-only rates are shown as percent", () => {
    expect(summarizeAmount([rate(7500, { unit: "percent" })], today)).toEqual({ kind: "percent", basisPoints: 7500 });
  });
});

describe("labels", () => {
  it("formats basis points", () => {
    expect(percentText(7500)).toBe("75%");
    expect(percentText(1050)).toBe("10.5%");
  });
  it("falls back for unknown keys", () => {
    expect(areaLabel("mystery")).toBe("mystery");
    expect(areaLabel(null)).toBe("אחר");
    expect(paymentModelLabel("automatic_grant")).toBe("מענק אוטומטי");
  });
});
