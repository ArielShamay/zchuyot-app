import { describe, expect, it } from "vitest";
import { gradeLabelHe, matchEligibility, matchOne, schoolGrade } from "./eligibility-matcher";
import { detectMissingGrants, grantExpectations } from "./grant-expectations";
import type { CatalogEntitlement, FamilyMemberInput, ProfileInput } from "./types";

const profile: ProfileInput = { disabilityPercent: 40, special100plus: false, injuryTypes: ["ptsd"], benefitTypes: ["tagmul"], recognizedBefore1996: false };
const ent = (code: string, rules: CatalogEntitlement["eligibilityRules"], over: Partial<CatalogEntitlement> = {}): CatalogEntitlement => ({
  code,
  nameHe: `זכות ${code}`,
  paymentModel: "claim_refund",
  eligibilityRules: rules,
  ...over,
});
const ref = "2026-11-18";
const kid = (id: string, birthDate: string | null, over: Partial<FamilyMemberInput> = {}): FamilyMemberInput => ({ id, name: `ילד ${id}`, relation: "child", birthDate, ...over });

describe("schoolGrade", () => {
  it("age 6 by Dec 31 enters grade 1 (school year starts Sep 1)", () => {
    expect(schoolGrade("2020-12-31", "2026-09-01")).toBe(1); // turns 6 in Dec 2026
    expect(schoolGrade("2021-01-01", "2026-09-01")).toBe(0); // turns 6 in Jan 2027 -> kindergarten
    expect(schoolGrade("2020-12-31", "2026-08-31")).toBe(0); // still in previous school year (Aug)
    expect(schoolGrade("2019-06-01", "2026-11-18")).toBe(2);
    expect(schoolGrade("2013-03-01", "2026-03-01")).toBe(7); // Mar belongs to the school year started previous Sep
  });
  it("kindergartens, out-of-range and override", () => {
    expect(schoolGrade("2021-06-01", "2026-11-18")).toBe(0);
    expect(schoolGrade("2022-06-01", "2026-11-18")).toBe(-1);
    expect(schoolGrade("2023-06-01", "2026-11-18")).toBe(-2);
    expect(schoolGrade("2025-06-01", "2026-11-18")).toBeNull();
    expect(schoolGrade("1990-06-01", "2026-11-18")).toBeNull();
    expect(schoolGrade(null, "2026-11-18")).toBeNull();
    expect(schoolGrade("2020-01-01", "2026-11-18", 9)).toBe(9);
    expect(schoolGrade(null, "2026-11-18", 0)).toBe(0);
  });
  it("labels", () => {
    expect(gradeLabelHe(1)).toBe("כיתה א'");
    expect(gradeLabelHe(12)).toBe("כיתה יב'");
    expect(gradeLabelHe(0)).toBe("גן חובה");
    expect(gradeLabelHe(-1)).toBe("גן טרום חובה");
    expect(gradeLabelHe(-2)).toBe("גן טרום טרום חובה");
    expect(gradeLabelHe(null)).toBeNull();
    expect(gradeLabelHe(-5)).toBeNull();
  });
});

describe("matchOne", () => {
  const run = (rules: CatalogEntitlement["eligibilityRules"], p: ProfileInput | null = profile, family: FamilyMemberInput[] = [], extra = {}) =>
    matchOne(ent("x", rules), { profile: p, family, refDate: ref, ...extra });

  it("empty rules -> needs_check (no promises)", () => {
    expect(run({}).status).toBe("needs_check");
  });
  it("disability threshold", () => {
    expect(run({ min_disability_percent: 20 }).status).toBe("likely_eligible");
    const low = run({ min_disability_percent: 50 });
    expect(low.status).toBe("not_eligible");
    expect(low.reasonsHe[0]).toContain("50%");
    expect(run({ min_disability_percent: 20 }, { ...profile, disabilityPercent: null }).status).toBe("needs_check");
    expect(run({ min_disability_percent: 20 }, null).status).toBe("needs_check");
  });
  it("pre-1996 threshold applies when recognised before 1996", () => {
    const rules = { min_disability_percent: 20, min_disability_percent_pre1996: 10 };
    const p = { ...profile, disabilityPercent: 15 };
    expect(run(rules, p).status).toBe("not_eligible");
    expect(run(rules, { ...p, recognizedBefore1996: true }).status).toBe("likely_eligible");
    expect(run({ min_disability_percent_pre1996: 10 }, p).status).toBe("likely_eligible");
  });
  it("injury types any-of", () => {
    expect(run({ injury_types: ["mental", "ptsd"] }).status).toBe("likely_eligible");
    expect(run({ injury_types: ["limbs"] }).status).toBe("not_eligible");
    expect(run({ injury_types: ["limbs"] }, { ...profile, injuryTypes: [] }).status).toBe("needs_check");
    expect(run({ injury_types: ["limbs"] }, null).status).toBe("needs_check");
  });
  it("special 100+ requirement", () => {
    expect(run({ requires_special_rating_100plus: true }).status).toBe("not_eligible");
    expect(run({ requires_special_rating_100plus: true }, { ...profile, special100plus: true }).status).toBe("likely_eligible");
    expect(run({ requires_special_rating_100plus: true }, null).status).toBe("not_eligible");
  });
  it("benefit types any-of", () => {
    expect(run({ requires_benefit_types: ["tagmul", "nitzrach"] }).status).toBe("likely_eligible");
    expect(run({ requires_benefit_types: ["tagam"] }).status).toBe("not_eligible");
    expect(run({ requires_benefit_types: ["tagam"] }, { ...profile, benefitTypes: [] }).status).toBe("needs_check");
  });
  it("children age window with matching members and grade", () => {
    const family = [kid("a", "2020-05-01"), kid("b", "2010-01-01"), kid("c", "2020-05-01", { isActive: false }), { id: "s", name: "בן זוג", relation: "spouse" as const, birthDate: "1980-01-01" }];
    const r = run({ child_age_min: 3, child_age_max: 8 }, profile, family);
    expect(r.status).toBe("likely_eligible");
    expect(r.matchingMembers).toHaveLength(1);
    expect(r.matchingMembers[0]).toMatchObject({ memberId: "a", ageYears: 6, gradeLabelHe: "כיתה א'" });
    expect(run({ child_age_min: 18 }, profile, family).status).toBe("not_eligible");
    expect(run({ child_age_max: 3 }, profile, family).status).toBe("not_eligible");
    expect(run({ child_age_min: 3 }, profile, []).status).toBe("not_eligible");
    expect(run({ child_age_min: 3 }, profile, [kid("n", null)]).status).toBe("needs_check");
    // open-ended max prints "+"
    expect(run({ child_age_min: 40 }, profile, family).reasonsHe[0]).toContain("40+");
    // mix of dated / undated children still evaluates the dated ones
    expect(run({ child_age_min: 3, child_age_max: 8 }, profile, [kid("a", "2020-05-01"), kid("n", null)]).status).toBe("likely_eligible");
  });
  it("in_use wins over likely/needs_check but not over not_eligible", () => {
    const inUse = new Set(["x"]);
    expect(run({ min_disability_percent: 20 }, profile, [], { inUseCodes: inUse }).status).toBe("in_use");
    expect(run({}, profile, [], { inUseCodes: inUse }).status).toBe("in_use");
    expect(run({ min_disability_percent: 90 }, profile, [], { inUseCodes: inUse }).status).toBe("not_eligible");
  });
  it("dismissed -> not_eligible", () => {
    const r = run({}, profile, [], { dismissedCodes: new Set(["x"]) });
    expect(r.status).toBe("not_eligible");
    expect(r.reasonsHe[0]).toContain("לא רלוונטית");
  });
  it("notes are appended as a reason", () => {
    const r = run({ min_disability_percent: 20, notes: "בכפוף לאישור" });
    expect(r.reasonsHe.join(" ")).toContain("בכפוף לאישור");
  });
  it("missing eligibilityRules object is tolerated", () => {
    const e = { ...ent("y", {}), eligibilityRules: undefined as unknown as CatalogEntitlement["eligibilityRules"] };
    expect(matchOne(e, { profile, family: [], refDate: ref }).status).toBe("needs_check");
  });
});

describe("matchEligibility", () => {
  it("maps every entitlement", () => {
    const r = matchEligibility({ profile, family: [], entitlements: [ent("a", { min_disability_percent: 10 }), ent("b", { min_disability_percent: 90 })], refDate: ref });
    expect(r.map((x) => x.status)).toEqual(["likely_eligible", "not_eligible"]);
  });
});

describe("grantExpectations / detectMissingGrants", () => {
  const grant = (code: string, month: number | null, over: Partial<CatalogEntitlement> = {}) =>
    ent(code, { min_disability_percent: 10 }, { paymentModel: "automatic_grant", paysInMonth: month, payslipCode: "777", ...over });
  const rate = (a: number | null, unit: "one_time" | "per_month" = "one_time") => ({ labelHe: "מענק", amountAgorot: a, unit, vat: "unknown" as const });

  it("lists only automatic grants paid in that month and eligible", () => {
    const catalog = [
      grant("june", 6, { rates: [rate(123_400)] }),
      grant("july", 7),
      grant("claim", 6, { paymentModel: "claim_refund" }),
      grant("too-high", 6, { eligibilityRules: { min_disability_percent: 90 } }),
      grant("unchecked", 6, { eligibilityRules: {}, payslipCode: null }),
      grant("nomonth", null),
    ];
    const r = grantExpectations(profile, [], catalog, "2026-06");
    expect(r.map((g) => g.entitlementCode).sort()).toEqual(["june", "unchecked"]);
    const june = r.find((g) => g.entitlementCode === "june")!;
    expect(june.expectedAgorot).toBe(123_400);
    expect(june.certainty).toBe("likely");
    const un = r.find((g) => g.entitlementCode === "unchecked")!;
    expect(un.certainty).toBe("possible");
    expect(un.payslipCode).toBeNull();
  });
  it("amount unknown when rate missing, null or ambiguous", () => {
    const month = (rates: ReturnType<typeof rate>[]) => grantExpectations(profile, [], [grant("g", 6, { rates })], "2026-06")[0].expectedAgorot;
    expect(month([])).toBeNull();
    expect(month([rate(null)])).toBeNull();
    expect(month([rate(100), rate(200)])).toBeNull();
    expect(month([rate(100), rate(100)])).toBe(100);
    expect(month([rate(100, "per_month")])).toBeNull();
  });
  it("detects missing grants after the payslip", () => {
    const expected = grantExpectations(profile, [], [grant("june", 6), grant("noCode", 6, { payslipCode: null })], "2026-06");
    // line present
    expect(detectMissingGrants(expected, [{ code: "777", label: "מענק", currentAgorot: 5 }], [])).toEqual(
      expected.filter((e) => e.payslipCode === null).map(() => expect.objectContaining({ entitlementCode: "noCode" })),
    );
    // nothing present
    const none = detectMissingGrants(expected, [], []);
    expect(none).toHaveLength(2);
    expect(none.find((m) => m.entitlementCode === "june")!.reasonHe).toContain("777");
    expect(none.find((m) => m.entitlementCode === "noCode")!.reasonHe).toContain("לא זוהה");
    // allocation counts; zero line does not
    expect(detectMissingGrants(expected, [{ code: "777", label: "x", currentAgorot: 0 }], [{ entitlementCode: "june", month: "2026-06" }])).toHaveLength(1);
    // possible grants are never reported missing
    const possible = grantExpectations(profile, [], [grant("p", 6, { eligibilityRules: {} })], "2026-06");
    expect(detectMissingGrants(possible, [], [])).toEqual([]);
  });
});
