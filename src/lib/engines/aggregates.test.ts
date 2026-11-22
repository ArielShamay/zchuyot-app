import { describe, expect, it } from "vitest";
import { capUtilization, groupExpenses, summarizeYear, type ClaimRow, type ExpenseRow } from "./aggregates";
import { addDays, addMonths, ageYears, compareIso, dayOfMonth, daysBetween, firstOfMonth, isIsoDate, monthKey, nextOccurrence, parseIso, todayIso } from "./dates";
import { formatAgorot, formatIsoDateHe, formatShortDateHe, plural } from "./format";

const claim = (over: Partial<ClaimRow>): ClaimRow => ({ id: "c", status: "submitted", year: 2026, requestedAgorot: 1000, expectedAgorot: 800, receivedAgorot: 0, gapReason: null, ...over });
const exp = (over: Partial<ExpenseRow>): ExpenseRow => ({ serviceDate: "2026-05-01", status: "pending_submission", amountPaidAgorot: 1000, expectedRefundAgorot: 800, ...over });

describe("summarizeYear", () => {
  it("received / unidentified by payment year", () => {
    const s = summarizeYear(
      2026,
      [
        { receivedOn: "2026-03-01", amountAgorot: 1000, allocatedAgorot: 400 },
        { receivedOn: "2025-12-31", amountAgorot: 9999, allocatedAgorot: 0 },
        { receivedOn: "2026-04-01", amountAgorot: 500, allocatedAgorot: 700 },
      ],
      [],
      [],
    );
    expect(s.receivedAgorot).toBe(1500);
    expect(s.unidentifiedAgorot).toBe(600);
  });
  it("in transit counts open claims, unknown expected counted separately", () => {
    const s = summarizeYear(
      2026,
      [],
      [
        claim({ id: "a", status: "submitted", expectedAgorot: 800, receivedAgorot: 0 }),
        claim({ id: "b", status: "partially_paid", expectedAgorot: 800, receivedAgorot: 300 }),
        claim({ id: "c", status: "approved", expectedAgorot: null }),
        claim({ id: "d", status: "paid", expectedAgorot: 800, receivedAgorot: 800 }),
        claim({ id: "e", status: "draft" }),
        claim({ id: "f", status: "submitted", year: 2025 }),
        claim({ id: "g", status: "in_review", expectedAgorot: 100, receivedAgorot: 500 }),
      ],
      [],
    );
    expect(s.inTransitAgorot).toBe(800 + 500);
    expect(s.inTransitUnknownCount).toBe(1);
  });
  it("unexplained gap only for finished claims with no/unknown reason", () => {
    const s = summarizeYear(
      2026,
      [],
      [
        claim({ id: "a", status: "closed", expectedAgorot: 800, receivedAgorot: 500, gapReason: null }),
        claim({ id: "b", status: "paid", expectedAgorot: 800, receivedAgorot: 700, gapReason: "unknown" }),
        claim({ id: "c", status: "closed", expectedAgorot: 800, receivedAgorot: 500, gapReason: "rate_cap" }),
        claim({ id: "d", status: "closed", expectedAgorot: 800, receivedAgorot: 800 }),
        claim({ id: "e", status: "closed", expectedAgorot: null, receivedAgorot: 100 }),
      ],
      [],
    );
    expect(s.unexplainedGapAgorot).toBe(300 + 100);
    expect(s.unexplainedGapCount).toBe(2);
  });
  it("not submitted + self participation from expenses", () => {
    const s = summarizeYear(
      2026,
      [],
      [],
      [
        exp({}),
        exp({ expectedRefundAgorot: null }),
        exp({ status: "in_claim", amountPaidAgorot: 2000, expectedRefundAgorot: 500 }),
        exp({ status: "not_for_submission" }),
        exp({ status: "rejected" }),
        exp({ serviceDate: "2025-05-01" }),
        exp({ amountPaidAgorot: 100, expectedRefundAgorot: 300 }),
      ],
    );
    expect(s.notSubmittedAgorot).toBe(800 + 300);
    expect(s.notSubmittedUnknownCount).toBe(1);
    expect(s.selfParticipationAgorot).toBe(200 + 1500 + 0);
  });
});

describe("groupExpenses / capUtilization", () => {
  it("groups by key, sorted by paid, skipping other years and statuses", () => {
    const rows = [
      exp({ providerId: "a", amountPaidAgorot: 500, expectedRefundAgorot: 400 }),
      exp({ providerId: "a", amountPaidAgorot: 500, expectedRefundAgorot: null }),
      exp({ providerId: "b", amountPaidAgorot: 5000, expectedRefundAgorot: 1000 }),
      exp({ providerId: "b", status: "rejected" }),
      exp({ providerId: "a", serviceDate: "2020-01-01" }),
      exp({}),
    ];
    const g = groupExpenses(2026, rows, (e) => e.providerId);
    expect(g.map((x) => x.key)).toEqual(["b", "a", "unknown"]);
    const a = g.find((x) => x.key === "a")!;
    expect(a).toMatchObject({ count: 2, paidAgorot: 1000, expectedAgorot: 400, unknownCount: 1, selfParticipationAgorot: 100 });
  });
  it("ties are ordered by key", () => {
    const g = groupExpenses(2026, [exp({ providerId: "z" }), exp({ providerId: "m" })], (e) => e.providerId);
    expect(g.map((x) => x.key)).toEqual(["m", "z"]);
  });
  it("cap utilization", () => {
    expect(capUtilization("k", 1000, 250)).toEqual({ key: "k", capAgorot: 1000, usedAgorot: 250, remainingAgorot: 750, pct: 25 });
    expect(capUtilization("k", 1000, 5000).pct).toBe(100);
    expect(capUtilization("k", 1000, -5).usedAgorot).toBe(0);
    expect(capUtilization("k", 0, 10).pct).toBe(0);
  });
});

describe("dates + format helpers", () => {
  it("validates and parses", () => {
    expect(isIsoDate("2026-02-29")).toBe(false);
    expect(isIsoDate("2024-02-29")).toBe(true);
    expect(isIsoDate("2024-2-9")).toBe(false);
    expect(isIsoDate(5)).toBe(false);
    expect(() => parseIso("nope")).toThrow();
  });
  it("arithmetic", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2026-01-15", -2)).toBe("2025-11-15");
    expect(addMonths("2026-12-15", 1)).toBe("2027-01-15");
    expect(daysBetween("2026-01-01", "2026-03-01")).toBe(59);
    expect(ageYears("2020-05-10", "2026-05-09")).toBe(5);
    expect(ageYears("2020-05-10", "2026-05-10")).toBe(6);
    expect(ageYears("2020-05-10", "2026-04-10")).toBe(5);
    expect(nextOccurrence("2026-03-01", 2, 29)).toBe("2027-02-28");
    expect(nextOccurrence("2026-03-01", 3, 1)).toBe("2026-03-01");
    expect(firstOfMonth("2026-03-17")).toBe("2026-03-01");
    expect(monthKey("2026-03-17")).toBe("2026-03");
    expect(dayOfMonth("2026-03-17")).toBe(17);
    expect(compareIso("a", "b")).toBe(-1);
    expect(compareIso("b", "a")).toBe(1);
    expect(compareIso("a", "a")).toBe(0);
    expect(todayIso(new Date("2026-06-30T21:30:00Z"))).toBe("2026-07-01");
    expect(todayIso(new Date("2026-06-30T21:30:00Z"), "UTC")).toBe("2026-06-30");
  });
  it("formats", () => {
    expect(formatAgorot(0)).toBe("0 ₪");
    expect(formatAgorot(170_718)).toBe("1,707.18 ₪");
    expect(formatAgorot(619_200)).toBe("6,192 ₪");
    expect(formatAgorot(-250)).toBe("-2.50 ₪");
    expect(formatAgorot(123_456_789)).toBe("1,234,567.89 ₪");
    expect(formatIsoDateHe("2026-01-05")).toBe("05/01/2026");
    expect(formatShortDateHe("2026-01-05")).toBe("5.1");
    expect(plural(1, "a", "b")).toBe("a");
    expect(plural(2, "a", "b")).toBe("b");
  });
});
