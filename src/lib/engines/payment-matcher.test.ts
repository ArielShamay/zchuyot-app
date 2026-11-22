import { describe, expect, it } from "vitest";
import { matchPayments, type ExpectedGrantCandidate, type OpenClaimCandidate } from "./payment-matcher";

const claim = (id: string, expected: number | null, over: Partial<OpenClaimCandidate> = {}): OpenClaimCandidate => ({
  id,
  labelHe: `בקשה ${id}`,
  status: "submitted",
  expectedAgorot: expected,
  requestedAgorot: (expected ?? 0) + 1000,
  allocatedAgorot: 0,
  submittedOn: "2026-09-10",
  ...over,
});
const item = (amount: number, over = {}) => ({ id: "i1", amountAgorot: amount, month: "2026-10-01", ...over });

describe("matchPayments claims", () => {
  it("exact amount scores highest, with a Hebrew reason", () => {
    const r = matchPayments([item(5000)], [claim("a", 5000), claim("b", 7000)]);
    expect(r[0]).toMatchObject({ kind: "exact_claim", targets: [{ type: "claim", id: "a", amountAgorot: 5000 }] });
    expect(r[0].confidence).toBeGreaterThan(0.9);
    expect(r[0].reasonHe).toContain("בקשה a");
    expect(r.find((s) => s.targets[0].id === "b")!.kind).toBe("partial_claim");
  });
  it("uses requested amount when expected unknown, with lower confidence", () => {
    const known = matchPayments([item(5000)], [claim("a", 5000)])[0];
    const unknown = matchPayments([item(6000)], [claim("a", null, { requestedAgorot: 6000 })])[0];
    expect(unknown.kind).toBe("exact_claim");
    expect(unknown.confidence).toBeLessThan(known.confidence);
  });
  it("accounts for already allocated money and skips fully allocated claims", () => {
    const r = matchPayments([item(2000)], [claim("a", 5000, { allocatedAgorot: 3000 }), claim("full", 1000, { allocatedAgorot: 1000 })]);
    expect(r).toHaveLength(1);
    expect(r[0].kind).toBe("exact_claim");
  });
  it("ignores claims in non matchable statuses and claims submitted after the payslip month", () => {
    const r = matchPayments(
      [item(5000)],
      [claim("draft", 5000, { status: "draft" }), claim("closed", 5000, { status: "closed" }), claim("late", 5000, { submittedOn: "2026-11-01" }), claim("ok", 5000, { submittedOn: "2026-10-31" })],
    );
    expect(r.map((s) => s.targets[0].id)).toEqual(["ok"]);
  });
  it("items without month do not apply the date filter", () => {
    const r = matchPayments([item(5000, { month: null })], [claim("late", 5000, { submittedOn: "2030-01-01" }), claim("nodate", 5000, { submittedOn: null })]);
    expect(r).toHaveLength(2);
  });
  it("needs_completion and approved statuses: approved gets the bonus, needs_completion not", () => {
    const a = matchPayments([item(5000)], [claim("a", 5000, { status: "approved" })])[0];
    const n = matchPayments([item(5000)], [claim("n", 5000, { status: "needs_completion" })])[0];
    expect(a.confidence).toBeGreaterThan(n.confidence);
  });
  it("subset sum across several claims", () => {
    const r = matchPayments([item(10_000)], [claim("a", 3000), claim("b", 7000), claim("c", 4000), claim("d", 6000)]);
    const sums = r.filter((s) => s.kind === "sum_of_claims");
    expect(sums.length).toBeGreaterThan(0);
    for (const s of sums) expect(s.targets.reduce((x, t) => x + t.amountAgorot, 0)).toBe(10_000);
    expect(sums[0].reasonHe).toContain("בקשות");
  });
  it("no subset when nothing sums", () => {
    const r = matchPayments([item(9999)], [claim("a", 3000), claim("b", 4000)]);
    expect(r.some((s) => s.kind === "sum_of_claims")).toBe(false);
  });
  it("limits suggestions per item and sorts by confidence", () => {
    const claims = Array.from({ length: 10 }, (_, i) => claim(`c${i}`, 100_000 + i));
    const r = matchPayments([item(5000)], claims);
    expect(r).toHaveLength(4);
    for (let i = 1; i < r.length; i++) expect(r[i - 1].confidence).toBeGreaterThanOrEqual(r[i].confidence);
  });
});

describe("matchPayments grants", () => {
  const grant = (over: Partial<ExpectedGrantCandidate> = {}): ExpectedGrantCandidate => ({
    key: "g:june",
    entitlementCode: "june-grant",
    nameHe: "מענק יוני",
    month: "2026-06",
    payslipCode: "777",
    expectedAgorot: 12_300,
    ...over,
  });
  const june = { month: "2026-06-01" };
  it("matches by payslip code, boosted by month and amount", () => {
    const full = matchPayments([item(12_300, { ...june, code: "777" })], [], [grant()])[0];
    expect(full.kind).toBe("grant_code");
    expect(full.confidence).toBeCloseTo(0.95, 2);
    expect(full.reasonHe).toContain("777");
    const codeOnly = matchPayments([item(999, { month: null, code: "777" })], [], [grant()])[0];
    expect(codeOnly.confidence).toBeCloseTo(0.7, 2);
    expect(codeOnly.reasonHe).not.toContain("צפוי בחודש");
  });
  it("matches by month and amount without a code", () => {
    const r = matchPayments([item(12_300, june)], [], [grant({ payslipCode: null })]);
    expect(r[0].kind).toBe("grant_amount");
    expect(r[0].targets[0]).toMatchObject({ type: "grant", entitlementCode: "june-grant" });
  });
  it("no match on wrong month, unknown amount or different code", () => {
    expect(matchPayments([item(12_300, { month: "2026-07-01" })], [], [grant({ payslipCode: null })])).toEqual([]);
    expect(matchPayments([item(12_300, june)], [], [grant({ payslipCode: null, expectedAgorot: null })])).toEqual([]);
    expect(matchPayments([item(1, { ...june, code: "888" })], [], [grant()])).toEqual([]);
    expect(matchPayments([item(1, { ...june, code: null })], [], [grant()])).toEqual([]);
  });
  it("grants and claims are ranked together", () => {
    const r = matchPayments([item(12_300, { ...june, code: "777" })], [claim("a", 12_300, { submittedOn: "2026-05-01" })], [grant()]);
    expect(r.map((s) => s.kind)).toContain("exact_claim");
    expect(r.map((s) => s.kind)).toContain("grant_code");
    expect(r[0].confidence).toBeGreaterThanOrEqual(r[1].confidence);
  });
});
