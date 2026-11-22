// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { namesMatch, prefillFromExtraction } from "./ocr-prefill";
import { splitEvenly, SplitSection, type SplitRow } from "./split-section";
import { hasActiveApproval, validateDraft } from "./receipt-fields";
import { unitModeOf } from "./data-units";
import type { MemberOpt, ProviderOpt, ReceiptDraft } from "./types";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
afterEach(cleanup);

const providers: ProviderOpt[] = [
  { id: "p1", name: "קליניקת אורן לוי", kind: "therapist", subcategory: null, entitlementId: "e1", businessNumber: "123456789", chargesVat: false },
  { id: "p2", name: "צהרון הדקל בע\"מ", kind: "afterschool", subcategory: null, entitlementId: null, businessNumber: null, chargesVat: true },
];
const members: MemberOpt[] = [
  { id: "m1", name: "דני כהן", relation: "self" },
  { id: "m2", name: "נועה", relation: "child" },
];
const draft: ReceiptDraft = { providerId: "p1", memberId: "m1", entitlementId: "e1", serviceDate: "2026-11-01", periodMonth: "", units: 1, sessionDates: [], amountAgorot: 22000, vatIncluded: true, receiptNumber: "", notes: "" };

describe("splitEvenly", () => {
  it("always adds up to the total", () => {
    expect(splitEvenly(10001, 3)).toEqual([3334, 3334, 3333]);
    expect(splitEvenly(10001, 3).reduce((a, b) => a + b, 0)).toBe(10001);
    expect(splitEvenly(500, 0)).toEqual([]);
  });
});

describe("ocr prefill", () => {
  it("matches names loosely", () => {
    expect(namesMatch('צהרון הדקל בע"מ', "צהרון הדקל")).toBe(true);
    expect(namesMatch("אבג", "דהו")).toBe(false);
  });
  it("fills only untouched fields and prefers business number", () => {
    const res = prefillFromExtraction(
      { provider_name: "שם אחר", provider_business_number: "123-456-789", receipt_number: "77", issue_date: "2026-10-05", amounts: { total_agorot: 45000 }, service_dates: ["2026-10-01", "2026-10-08"], units_count: null, beneficiary_name: "נועה כהן" },
      { providers, members, untouched: (k) => k !== "receiptNumber" },
    );
    expect(res.patch.providerId).toBe("p1");
    expect(res.patch.memberId).toBe("m2");
    expect(res.patch.amountAgorot).toBe(45000);
    expect(res.patch.units).toBe(2);
    expect(res.patch.receiptNumber).toBeUndefined();
    expect(res.newProviderName).toBeNull();
  });
  it("suggests adding an unknown provider", () => {
    const res = prefillFromExtraction(
      { provider_name: "מטפלת חדשה", provider_business_number: null, receipt_number: null, issue_date: null, amounts: { total_agorot: null }, service_dates: [], units_count: null, beneficiary_name: null },
      { providers, members, untouched: () => true },
    );
    expect(res.newProviderName).toBe("מטפלת חדשה");
  });
});

describe("validation and helpers", () => {
  it("asks calmly for what is missing", () => {
    const e = validateDraft({ ...draft, providerId: null, amountAgorot: null }, { split: false });
    expect(e.providerId).toContain("ספק");
    expect(e.amountAgorot).toContain("סכום");
    expect(validateDraft(draft, { split: false })).toEqual({});
    expect(validateDraft({ ...draft, memberId: null }, { split: true }).memberId).toBeUndefined();
  });
  it("checks approval validity on the service date", () => {
    const a = [{ providerId: "p1", entitlementId: "e1", familyMemberId: null, issuedAt: "2026-01-01", validUntil: "2026-12-31" }];
    expect(hasActiveApproval(a, draft, "2026-11-18")).toBe(true);
    expect(hasActiveApproval(a, { ...draft, serviceDate: "2027-02-01" }, "2026-11-18")).toBe(false);
  });
  it("derives the unit mode from rate units", () => {
    expect(unitModeOf([{ unit: "per_year" }, { unit: "per_session" }])).toBe("session");
    expect(unitModeOf([{ unit: "per_month" }])).toBe("month");
    expect(unitModeOf([])).toBe("single");
  });
});

describe("SplitSection", () => {
  it("splits evenly when people are ticked and reports the sum", () => {
    let rows: SplitRow[] = [];
    const { rerender } = render(<SplitSection members={members} rows={rows} onRowsChange={(r) => (rows = r)} total={10000} unitNoun={null} />);
    fireEvent.click(screen.getByRole("checkbox", { name: /דני כהן/ }));
    expect(rows).toEqual([{ memberId: "m1", amountAgorot: 10000, units: 1 }]);
    rerender(<SplitSection members={members} rows={rows} onRowsChange={(r) => (rows = r)} total={10000} unitNoun={null} />);
    fireEvent.click(screen.getByRole("checkbox", { name: /נועה/ }));
    expect(rows.map((r) => r.amountAgorot)).toEqual([5000, 5000]);
  });
});
