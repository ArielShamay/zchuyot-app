import { describe, expect, it } from "vitest";
import { EMPTY_STATE, notificationRules, resolveDeadline, type NotificationRulesState } from "./notification-rules";
import type { CatalogEntitlement } from "./types";

const at = (iso: string) => new Date(`${iso}T09:00:00+02:00`);
const run = (iso: string, patch: Partial<NotificationRulesState>) => notificationRules(at(iso), { ...EMPTY_STATE, ...patch });
const kinds = (r: ReturnType<typeof run>) => r.map((x) => x.kind);

describe("notificationRules", () => {
  it("returns nothing for an empty household", () => {
    expect(run("2026-11-18", {})).toEqual([]);
  });

  it("1. monthly submission: from the chosen day, only with pending baskets, deduped per month", () => {
    const baskets = [
      { providerId: "p1", providerName: "א", month: "2026-10", expenseCount: 2, expectedAgorot: 100_000 },
      { providerId: "p2", providerName: "ב", month: "2026-10", expenseCount: 1, expectedAgorot: 50_000 },
    ];
    expect(run("2026-11-22", { pendingBaskets: baskets })).toEqual([]);
    const r = run("2026-11-23", { pendingBaskets: baskets });
    expect(r).toHaveLength(1);
    expect(r[0].bodyHe).toContain("2 ספקים");
    expect(r[0].bodyHe).toContain("1,500 ₪");
    expect(r[0].dedupeKey).toBe("monthly_submission:2026-11");
    expect(run("2026-11-28", { pendingBaskets: baskets })[0].dedupeKey).toBe("monthly_submission:2026-11");
    const unknown = run("2026-11-23", { pendingBaskets: [{ ...baskets[0], expectedAgorot: null }] })[0];
    expect(unknown.bodyHe).not.toContain("₪");
    expect(unknown.bodyHe).toContain("1 ספק");
    expect(run("2026-11-10", { submissionDay: 10, pendingBaskets: baskets })).toHaveLength(1);
  });

  it("2. missing receipt from a recurring provider", () => {
    const providers = [
      { id: "a", name: "אודי", isActive: true, expenseMonths: ["2026-08", "2026-09", "2026-10"] },
      { id: "b", name: "בודד", isActive: true, expenseMonths: ["2026-10"] },
      { id: "c", name: "ישן", isActive: false, expenseMonths: ["2026-08", "2026-09"] },
      { id: "d", name: "כבר הגיש", isActive: true, expenseMonths: ["2026-09", "2026-10", "2026-11"] },
    ];
    expect(run("2026-11-19", { providers })).toEqual([]); // too early in the month
    const r = run("2026-11-20", { providers });
    expect(r).toHaveLength(1);
    expect(r[0].bodyHe).toContain("אודי");
    expect(r[0].dedupeKey).toBe("missing_receipt:a:2026-11");
    // year boundary: looks at Dec/Nov/Oct for January
    const jan = run("2027-01-25", { providers: [{ id: "x", name: "ז", isActive: true, expenseMonths: ["2026-12", "2026-11"] }] });
    expect(kinds(jan)).toContain("missing_recurring_receipt");
  });

  it("3. 45 days without payment, and 30 day balance reminder", () => {
    const base = { id: "c1", labelHe: "צהרון שוהם", receivedAgorot: 0, lastPaymentOn: null, statusChangedOn: "2026-10-01" };
    expect(run("2026-11-18", { claims: [{ ...base, status: "submitted", submittedOn: "2026-10-05" }] })).toEqual([]);
    const r = run("2026-11-18", { claims: [{ ...base, status: "submitted", submittedOn: "2026-10-04", modReferenceNumber: "81146024" }] });
    expect(r[0].kind).toBe("claim_unpaid_45d");
    expect(r[0].bodyHe).toContain("הוגשה ב־04.10.2026");
    expect(r[0].bodyHe).not.toContain("לפני");
    expect(r[0].claimId).toBe("c1");
    expect(r[0].taskKey).toBe("claim:c1:unpaid");
    expect(r[0].bodyHe).toContain("81146024");
    expect(r[0].link).toBe("/claims/c1");
    expect(r[0].priority).toBe("high");
    const noRef = run("2026-11-18", { claims: [{ ...base, status: "approved", submittedOn: "2026-09-01" }] });
    expect(noRef[0].bodyHe).not.toContain("מספר הפנייה");
    expect(run("2026-11-18", { claims: [{ ...base, status: "paid", submittedOn: "2026-01-01" }] })).toEqual([]);
    expect(run("2026-11-18", { claims: [{ ...base, status: "submitted", submittedOn: "2026-01-01", receivedAgorot: 1 }] })).toEqual([]);
    expect(run("2026-11-18", { claims: [{ ...base, status: "submitted", submittedOn: null }] })).toEqual([]);
    const bal = run("2026-11-18", { claims: [{ ...base, status: "partially_paid", submittedOn: "2026-08-01", receivedAgorot: 5, lastPaymentOn: "2026-10-18" }] });
    expect(bal[0].kind).toBe("claim_balance_30d");
    expect(bal[0].bodyHe).toContain("18.10.2026");
    expect(bal[0].bodyHe).not.toMatch(/לפני \d+ ימים/);
    expect(bal[0].taskKey).toBe("claim:c1:balance");
    expect(run("2026-11-18", { claims: [{ ...base, status: "partially_paid", submittedOn: "2026-08-01", receivedAgorot: 5, lastPaymentOn: "2026-11-01" }] })).toEqual([]);
    expect(run("2026-11-18", { claims: [{ ...base, status: "partially_paid", submittedOn: "2026-08-01", receivedAgorot: 5, lastPaymentOn: null }] })).toEqual([]);
  });

  it("4. needs_completion untouched for 3 days", () => {
    const c = { id: "c2", labelHe: "אלי סבן", status: "needs_completion" as const, submittedOn: "2026-10-01", receivedAgorot: 0, lastPaymentOn: null };
    expect(run("2026-11-18", { claims: [{ ...c, statusChangedOn: "2026-11-16" }] })).toEqual([]);
    const r = run("2026-11-18", { claims: [{ ...c, statusChangedOn: "2026-11-15" }] });
    expect(r[0].kind).toBe("completion_untouched");
    expect(r[0].bodyHe).toContain("נשארה השלמה אחת לבקשת אלי סבן");
    expect(r[0]).toMatchObject({ claimId: "c2", taskKey: "claim:c2:completion" });
  });

  it("5. approval expiring at 30 and 7 days; inactive/expired ignored", () => {
    const a = (validUntil: string | null, status = "active") => ({ id: "ap", labelHe: "טיפול אצל אלי סבן", validUntil, quotaUnits: null, usedUnits: 0, status });
    expect(run("2026-11-18", { approvals: [a("2026-12-19")] })).toEqual([]);
    const r30 = run("2026-11-18", { approvals: [a("2026-12-18")] });
    expect(r30[0].dedupeKey).toBe("approval_expiring:ap:30");
    expect(r30[0].bodyHe).toContain("18.12");
    expect(r30[0].priority).toBe("normal");
    const r7 = run("2026-11-18", { approvals: [a("2026-11-25")] });
    expect(r7[0].dedupeKey).toBe("approval_expiring:ap:7");
    expect(r7[0].priority).toBe("high");
    expect(run("2026-11-18", { approvals: [a("2026-11-18")] })).toHaveLength(1);
    expect(run("2026-11-18", { approvals: [a("2026-11-17")] })).toEqual([]);
    expect(run("2026-11-18", { approvals: [a("2026-11-25", "expired")] })).toEqual([]);
    expect(run("2026-11-18", { approvals: [a(null)] })).toEqual([]);
  });

  it("6. quota nearly used (2 or 1 left)", () => {
    const a = (quota: number | null, used: number) => ({ id: "q", labelHe: "פיזיותרפיה", validUntil: null, quotaUnits: quota, usedUnits: used, status: "active" });
    expect(run("2026-11-18", { approvals: [a(10, 7)] })).toEqual([]);
    expect(run("2026-11-18", { approvals: [a(10, 8)] })[0].bodyHe).toBe("נשארו 2 מפגשים מאושרים בפיזיותרפיה.");
    expect(run("2026-11-18", { approvals: [a(10, 9)] })[0].bodyHe).toContain("נשאר מפגש אחד");
    expect(run("2026-11-18", { approvals: [a(10, 10)] })).toEqual([]);
    expect(run("2026-11-18", { approvals: [a(null, 3)] })).toEqual([]);
  });

  it("7. annual cap at 80% and when fully used", () => {
    const cap = (used: number, capAmt = 100_000) => ({ key: "camp:dani", labelHe: "הקייטנה לדניאל", capAgorot: capAmt, usedAgorot: used, year: 2026 });
    expect(run("2026-11-18", { caps: [cap(79_999)] })).toEqual([]);
    const r = run("2026-11-18", { caps: [cap(80_000)] });
    expect(r[0].bodyHe).toBe("נוצלו 80% מתקרת הקייטנה לדניאל השנה.");
    expect(r[0].dedupeKey).toBe("cap_80:camp:dani:2026");
    expect(run("2026-11-18", { caps: [cap(100_000)] })[0].bodyHe).toContain("נוצלה כל התקרה");
    expect(run("2026-11-18", { caps: [cap(500, 0)] })).toEqual([]);
  });

  it("8. unused annual wallet only in October and November", () => {
    const w = (bal: number | null, year = 2026) => ({ entitlementCode: "wallet", nameHe: "ארנק רפואה משלימה", balanceAgorot: bal, year });
    expect(run("2026-09-30", { wallets: [w(450_000)] })).toEqual([]);
    const oct = run("2026-10-01", { wallets: [w(450_000)] });
    expect(oct[0].bodyHe).toContain("4,500 ₪");
    expect(oct[0].bodyHe).toContain("לא עוברת");
    expect(run("2026-11-30", { wallets: [w(450_000)] })[0].dedupeKey).toBe("wallet_unused:wallet:2026-11");
    expect(run("2026-12-01", { wallets: [w(450_000)] })).toEqual([]);
    expect(run("2026-11-18", { wallets: [w(0)] })).toEqual([]);
    expect(run("2026-11-18", { wallets: [w(null)] })).toEqual([]);
    expect(run("2026-11-18", { wallets: [w(100, 2025)] })).toEqual([]);
  });

  it("9. grant missing after payslip", () => {
    const r = run("2026-07-05", {
      missingGrants: [
        { entitlementCode: "recovery", nameHe: "מענק הבראה", month: "2026-06", payslipCode: "123" },
        { entitlementCode: "clothes", nameHe: "מענק ביגוד", month: "2026-06", payslipCode: null },
      ],
    });
    expect(r).toHaveLength(2);
    expect(r[0].bodyHe).toContain("בחודש 6");
    expect(r[0].bodyHe).toContain("קוד 123");
    expect(r[1].bodyHe).not.toContain("קוד");
    expect(r[0].dedupeKey).toBe("grant_missing:recovery:2026-06");
  });

  describe("10. event deadlines", () => {
    const barMitzva: CatalogEntitlement = {
      code: "bar-mitzva",
      nameHe: "בר המצווה",
      paymentModel: "event_grant",
      eligibilityRules: { child_age_min: 13 },
      deadlineRule: { type: "months_after_event", value: 12 },
      rates: [{ labelHe: "מענק", amountAgorot: 300_000, unit: "one_time", vat: "unknown" }],
    };
    const family = [
      { id: "k1", name: "אורי", relation: "child" as const, birthDate: "2013-12-18" },
      { id: "k2", name: "תם", relation: "child" as const, birthDate: null },
      { id: "k3", name: "ישן", relation: "child" as const, birthDate: "2013-12-18", isActive: false },
      { id: "sp", name: "בן זוג", relation: "spouse" as const, birthDate: "2013-12-18" },
    ];
    it("upcoming event within 30 days with amount only if the catalog has one", () => {
      const r = run("2026-11-18", { entitlements: [barMitzva], family });
      expect(r).toHaveLength(1);
      expect(r[0].bodyHe).toContain("ב־18.12.2026");
      expect(r[0].bodyHe).toContain("3,000 ₪");
      expect(r[0].dedupeKey).toBe("event:bar-mitzva:k1:soon");
      expect(run("2026-11-17", { entitlements: [barMitzva], family })).toEqual([]);
      const noAmount = run("2026-12-18", { entitlements: [{ ...barMitzva, rates: [] }], family });
      expect(noAmount[0].bodyHe).toContain("היום");
      expect(noAmount[0].bodyHe).not.toContain("₪");
    });
    it("deadline stages after the event", () => {
      const d30 = run("2027-11-20", { entitlements: [barMitzva], family });
      expect(d30[0].dedupeKey).toBe("event:bar-mitzva:k1:deadline30");
      expect(d30[0].bodyHe).toContain("18/12/2027");
      const d7 = run("2027-12-12", { entitlements: [barMitzva], family });
      expect(d7[0].dedupeKey).toBe("event:bar-mitzva:k1:deadline7");
      expect(run("2027-10-01", { entitlements: [barMitzva], family })).toEqual([]);
      expect(run("2027-12-19", { entitlements: [barMitzva], family })).toEqual([]);
    });
    it("needs event_grant with child_age_min; no deadline rule means no deadline stage", () => {
      expect(run("2026-11-18", { entitlements: [{ ...barMitzva, paymentModel: "claim_refund" }], family })).toEqual([]);
      expect(run("2026-11-18", { entitlements: [{ ...barMitzva, eligibilityRules: {} }], family })).toEqual([]);
      expect(run("2027-11-20", { entitlements: [{ ...barMitzva, deadlineRule: null }], family })).toEqual([]);
      expect(run("2027-11-20", { entitlements: [{ ...barMitzva, deadlineRule: { type: "fixed_date", value: "x" } }], family })).toEqual([]);
    });
  });

  describe("11. entitlement deadlines", () => {
    const e = (deadlineRule: CatalogEntitlement["deadlineRule"]): CatalogEntitlement => ({
      code: "complementary",
      nameHe: "קבלות רפואה משלימה",
      paymentModel: "claim_refund",
      eligibilityRules: {},
      deadlineRule,
    });
    it("fixed date at 30 and 7 days", () => {
      const rule = { type: "fixed_date", value: "2026-12-31" };
      expect(run("2026-11-30", { entitlements: [e(rule)] })).toEqual([]);
      const r = run("2026-12-01", { entitlements: [e(rule)] });
      expect(r[0].bodyHe).toBe("המועד להגשה עבור קבלות רפואה משלימה הוא 31/12/2026.");
      expect(r[0].dedupeKey).toContain(":30");
      expect(run("2026-12-24", { entitlements: [e(rule)] })[0].dedupeKey).toContain(":7");
      expect(kinds(run("2027-01-01", { entitlements: [e(rule)] }))).not.toContain("entitlement_deadline");
    });
    it("recurring MM-DD and date ranges", () => {
      expect(run("2026-12-20", { entitlements: [e({ type: "fixed_date", value: "12-31" })] })).toHaveLength(1);
      expect(run("2026-12-20", { entitlements: [e({ type: "date_range", value: { from: "02-01", to: "12-31" } })] })).toHaveLength(1);
      expect(run("2026-12-20", { entitlements: [e({ type: "date_range", value: { from: "02-01", to: "2026-12-31" } })] })).toHaveLength(1);
    });
    it("ignores unusable rules", () => {
      expect(run("2026-12-20", { entitlements: [e(null)] })).toEqual([]);
      expect(run("2026-12-20", { entitlements: [e({ type: "fixed_date", value: "garbage" })] })).toEqual([]);
      expect(run("2026-12-20", { entitlements: [e({ type: "fixed_date", value: 5 })] })).toEqual([]);
      expect(run("2026-12-20", { entitlements: [e({ type: "date_range", value: {} })] })).toEqual([]);
      expect(run("2026-12-20", { entitlements: [e({ type: "months_after_event", value: 12 })] })).toEqual([]);
    });
    it("resolveDeadline", () => {
      expect(resolveDeadline("2026-05-05", "2026-01-01")).toBe("2026-05-05");
      expect(resolveDeadline("03-01", "2026-05-05")).toBe("2027-03-01");
      expect(resolveDeadline("13-01", "2026-05-05")).toBeNull();
      expect(resolveDeadline("12-40", "2026-05-05")).toBeNull();
      expect(resolveDeadline("00-10", "2026-05-05")).toBeNull();
    });
  });

  it("12. yearly rate update in early January and after a content change", () => {
    expect(run("2027-01-02", {})[0].kind).toBe("rate_update");
    expect(run("2027-01-02", {})[0].dedupeKey).toBe("rate_update:2027");
    expect(run("2027-01-16", {})).toEqual([]);
    const ch = run("2026-11-18", { recentRateChanges: [{ entitlementCode: "x", nameHe: "צהרון", validFrom: "2026-11-10" }] });
    expect(ch[0].bodyHe).toContain("צהרון");
    expect(run("2026-11-18", { recentRateChanges: [{ entitlementCode: "x", nameHe: "צהרון", validFrom: "2026-10-01" }] })).toEqual([]);
    expect(run("2026-11-18", { recentRateChanges: [{ entitlementCode: "x", nameHe: "צהרון", validFrom: "2026-12-01" }] })).toEqual([]);
  });

  it("copy never contains exclamation marks and every item has a link", () => {
    const all = [
      ...run("2026-11-23", {
        pendingBaskets: [{ providerId: "p", providerName: "א", month: "2026-10", expenseCount: 1, expectedAgorot: 100 }],
        providers: [{ id: "a", name: "אודי", isActive: true, expenseMonths: ["2026-08", "2026-09"] }],
        claims: [{ id: "c", labelHe: "ב", status: "submitted", submittedOn: "2026-09-01", statusChangedOn: "2026-09-01", receivedAgorot: 0, lastPaymentOn: null }],
        approvals: [{ id: "ap", labelHe: "ג", validUntil: "2026-11-30", quotaUnits: 5, usedUnits: 4, status: "active" }],
        caps: [{ key: "k", labelHe: "ד", capAgorot: 100, usedAgorot: 90, year: 2026 }],
        wallets: [{ entitlementCode: "w", nameHe: "ה", balanceAgorot: 100, year: 2026 }],
        missingGrants: [{ entitlementCode: "m", nameHe: "ו", month: "2026-06", payslipCode: null }],
      }),
      ...run("2027-01-03", {}),
    ];
    expect(all.length).toBeGreaterThan(8);
    for (const n of all) {
      expect(n.titleHe + n.bodyHe).not.toContain("!");
      expect(n.link.startsWith("/")).toBe(true);
      expect(n.dedupeKey).toBeTruthy();
    }
  });

  it("uses Israel local date (UTC late evening already next day)", () => {
    // 2026-11-22T22:30Z is 2026-11-23 00:30 in Israel
    const r = notificationRules(new Date("2026-11-22T22:30:00Z"), {
      ...EMPTY_STATE,
      pendingBaskets: [{ providerId: "p", providerName: "א", month: "2026-10", expenseCount: 1, expectedAgorot: 100 }],
    });
    expect(r).toHaveLength(1);
  });
});
