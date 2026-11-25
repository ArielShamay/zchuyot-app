import { describe, expect, it } from "vitest";
import {
  agorotToShekels,
  formatDate,
  formatDays,
  formatMoney,
  formatMonth,
  formatRelativeDays,
  formatSessions,
  parseDisplayDate,
  parseShekels,
  percentOf,
  pluralize,
  plurals,
  relativeDays,
  shekelsToAgorot,
  toDate,
} from "./format";

const clean = (s: string) =>
  s
    .replace(/[‎‏ ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

describe("money", () => {
  it("converts between agorot and shekels without float noise", () => {
    expect(agorotToShekels(170718)).toBe(1707.18);
    expect(shekelsToAgorot(1707.18)).toBe(170718);
    expect(shekelsToAgorot(1.1)).toBe(110);
    expect(shekelsToAgorot(0.29)).toBe(29);
  });
  it("formats ILS with thousands separators", () => {
    expect(clean(formatMoney(152400))).toBe("1,524 ₪");
    expect(clean(formatMoney(170718))).toBe("1,707.18 ₪");
    expect(clean(formatMoney(0))).toBe("0 ₪");
    expect(clean(formatMoney(152400, { fraction: "always" }))).toBe("1,524.00 ₪");
    expect(clean(formatMoney(170718, { fraction: "never" }))).toBe("1,707 ₪");
  });
  it("supports explicit sign", () => {
    expect(clean(formatMoney(25000, { sign: true }))).toContain("+");
    expect(clean(formatMoney(-25000))).toContain("-");
    expect(clean(formatMoney(0, { sign: true }))).not.toContain("+");
  });
  it("parses typed amounts", () => {
    expect(parseShekels("1,524")).toBe(1524);
    expect(parseShekels("1524.50")).toBe(1524.5);
    expect(parseShekels("387,5")).toBe(387.5);
    expect(parseShekels("₪ 1,200")).toBe(1200);
    expect(parseShekels("1,234,567.89")).toBe(1234567.89);
    expect(parseShekels("")).toBeNull();
    expect(parseShekels("abc")).toBeNull();
  });
});

describe("dates", () => {
  it("formats numeric and long", () => {
    expect(formatDate("2026-11-18")).toBe("18.11.2026");
    expect(formatDate(new Date(2026, 0, 5))).toBe("05.01.2026");
    expect(formatDate("2026-11-18", "long")).toBe("18 בנובמבר 2026");
    expect(formatDate("garbage")).toBe("");
  });
  it("parses ISO dates as local (no timezone shift)", () => {
    const d = toDate("2026-09-01");
    expect(d.getDate()).toBe(1);
    expect(d.getMonth()).toBe(8);
  });
  it("formats month", () => {
    expect(formatMonth("2026-09")).toBe("ספטמבר 2026");
    expect(formatMonth(new Date(2026, 11, 3))).toBe("דצמבר 2026");
  });
  it("parses display dates strictly", () => {
    expect(parseDisplayDate("31.12.2026")?.getMonth()).toBe(11);
    expect(parseDisplayDate("31.02.2026")).toBeNull();
    expect(parseDisplayDate("1/2/2026")?.getDate()).toBe(1);
    expect(parseDisplayDate("12.2026")).toBeNull();
  });
  it("computes relative days", () => {
    const now = new Date(2026, 10, 18, 15, 30);
    expect(relativeDays("2026-11-25", now)).toBe(7);
    expect(relativeDays("2026-11-18", now)).toBe(0);
    expect(formatRelativeDays("2026-11-25", now)).toBe("בעוד 7 ימים");
    expect(formatRelativeDays("2026-11-18", now)).toBe("היום");
    expect(formatRelativeDays("2026-11-19", now)).toBe("מחר");
    expect(formatRelativeDays("2026-11-20", now)).toBe("בעוד יומיים");
    expect(formatRelativeDays("2026-11-17", now)).toBe("אתמול");
    expect(formatRelativeDays("2026-11-15", now)).toBe("לפני 3 ימים");
  });
});

describe("plurals", () => {
  it("handles Hebrew counts", () => {
    expect(formatSessions(1)).toBe("מפגש אחד");
    expect(formatSessions(2)).toBe("2 מפגשים");
    expect(formatSessions(0)).toBe("0 מפגשים");
    expect(formatSessions(1200)).toBe("1,200 מפגשים");
    expect(formatDays(2)).toBe("יומיים");
    expect(pluralize(1, plurals.receipts)).toBe("קבלה אחת");
    expect(pluralize(4, plurals.receipts)).toBe("4 קבלות");
    expect(pluralize(0, { ...plurals.tasks, zero: "אין משימות" })).toBe("אין משימות");
  });
});

describe("percentOf", () => {
  it("clamps", () => {
    expect(percentOf(1200, 1707)).toBe(70);
    expect(percentOf(5000, 1000)).toBe(100);
    expect(percentOf(10, 0)).toBe(0);
  });
});

import { formatDateTime as fdt, formatMoment as fm, hasRealTime as hrt } from "./format";
describe("date and time (Israel)", () => {
  it("formats in Israel time regardless of the server zone", () => {
    expect(fdt(new Date("2026-11-25T12:32:00Z"))).toBe("25.11.2026 · 14:32");
  });
  it("shows the date only for placeholder (round) times", () => {
    expect(hrt(new Date("2026-11-20T10:00:00.000Z"))).toBe(false);
    expect(fm(new Date("2026-11-20T10:00:00.000Z"))).toBe("20.11.2026");
    expect(fm(new Date("2026-11-20T10:07:31.000Z"))).toBe("20.11.2026 · 12:07");
  });
});
