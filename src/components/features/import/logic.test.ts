import { describe, expect, it } from "vitest";
import {
  buildPreview,
  buildPreviewRow,
  collectStatusTexts,
  guessMapping,
  guessStatus,
  isRowImportable,
  parseAmounts,
  parseDate,
  parseMonths,
  summarizePreview,
  type Cell,
  type Mapping,
} from "./logic";

const TODAY = "2026-11-18";

describe("guessMapping", () => {
  it("maps typical Hebrew headers", () => {
    const m = guessMapping(["תאריך", "ספק", "מוטב", "תיאור", "ביקשתי", "התקבל", "חודש קבלה", "סטטוס", "הערות"]);
    expect(m).toEqual({ date: 0, provider: 1, beneficiary: 2, description: 3, requested: 4, received: 5, receivedMonth: 6, status: 7, notes: 8 });
  });
  it("does not map 'amount received' to requested and uses each column once", () => {
    const m = guessMapping(["תאריך הגשה", "שם ספק", "סכום", "סכום שהתקבל", "טופל"]);
    expect(m.requested).toBe(2);
    expect(m.received).toBe(3);
    expect(m.status).toBe(4);
    expect(new Set(Object.values(m)).size).toBe(Object.values(m).length);
  });
  it("tolerates quotes and unknown columns", () => {
    const m = guessMapping(["x", 'ש"ח', "תיאור ההוצאה"]);
    expect(m.description).toBe(2);
    expect(m.date).toBeUndefined();
  });
});

describe("parseDate", () => {
  it("parses d/m/yyyy, d.m.yy, ISO and Excel serials", () => {
    expect(parseDate("6/1/2026", TODAY).iso).toBe("2026-01-06");
    expect(parseDate("3.2.26", TODAY).iso).toBe("2026-02-03");
    expect(parseDate("2026-10-31", TODAY).iso).toBe("2026-10-31");
    expect(parseDate(46023, TODAY).iso).toBe("2026-01-01");
  });
  it("rejects impossible dates and garbage", () => {
    expect(parseDate("31/2/2026", TODAY).iso).toBeNull();
    expect(parseDate("בקרוב", TODAY).iso).toBeNull();
  });
  it("flags suspicious years and far-future dates", () => {
    expect(parseDate("6.1.2005", TODAY).suspicious).toBe(true);
    expect(parseDate("1.1.2031", TODAY).suspicious).toBe(true);
    expect(parseDate("1.10.2026", TODAY).suspicious).toBe(false);
  });
});

describe("parseAmounts", () => {
  it("splits a+b into several amounts", () => {
    expect(parseAmounts("3447+383")).toEqual({ amounts: [344700, 38300], invalid: false });
  });
  it("handles thousands separators, decimals and currency signs", () => {
    expect(parseAmounts("1,234.50")).toEqual({ amounts: [123450], invalid: false });
    expect(parseAmounts("₪ 1,707.18")).toEqual({ amounts: [170718], invalid: false });
    expect(parseAmounts("1707,18").amounts).toEqual([170718]);
    expect(parseAmounts(450).amounts).toEqual([45000]);
  });
  it("flags garbage and ignores empty", () => {
    expect(parseAmounts("abc").invalid).toBe(true);
    expect(parseAmounts("").amounts).toEqual([]);
    expect(parseAmounts(0).amounts).toEqual([]);
  });
});

describe("parseMonths", () => {
  it("parses m/yy, month names and lists", () => {
    expect(parseMonths("11/25", 2026)).toEqual(["2025-11-01"]);
    expect(parseMonths("נובמבר 2025", 2026)).toEqual(["2025-11-01"]);
    expect(parseMonths("מאי ונובמבר 25", 2026)).toEqual(["2025-05-01", "2025-11-01"]);
    expect(parseMonths("דצמבר", 2025)).toEqual(["2025-12-01"]);
    expect(parseMonths("2025-11-30", 2026)).toEqual(["2025-11-01"]);
  });
  it("returns empty for unknown text", () => {
    expect(parseMonths("בקרוב", 2026)).toEqual([]);
    expect(parseMonths(null, 2026)).toEqual([]);
  });
});

describe("guessStatus", () => {
  it("maps common Hebrew status texts", () => {
    expect(guessStatus("טופל")).toBe("paid");
    expect(guessStatus("להגיש שוב")).toBe("needs_completion");
    expect(guessStatus("הגשתי ב7/11")).toBe("submitted");
    expect(guessStatus("נדחה")).toBe("rejected");
    expect(guessStatus("בטיפול")).toBe("in_review");
    expect(guessStatus("להגיש")).toBe("not_submitted");
    expect(guessStatus("")).toBeNull();
    expect(guessStatus("משהו אחר")).toBeNull();
  });
});

const mapping: Mapping = { date: 0, provider: 1, beneficiary: 2, description: 3, requested: 4, received: 5, receivedMonth: 6, status: 7, notes: 8 };
const opts = { todayIso: TODAY, statusMap: {} };
const row = (...c: Cell[]) => c;

describe("buildPreviewRow", () => {
  it("builds a clean paid row", () => {
    const r = buildPreviewRow(row("1.10.2026", "אלי", "אורי", "פגישות", 1000, 800, "10/26", "טופל", ""), 2, mapping, opts)!;
    expect(r.date).toBe("2026-10-01");
    expect(r.requestedAgorot).toBe(100000);
    expect(r.payments).toEqual([{ amountAgorot: 80000, month: "2026-10-01" }]);
    expect(r.status).toBe("paid");
    expect(r.issues).toEqual([]);
    expect(isRowImportable(r)).toBe(true);
  });
  it("splits a+b received amounts into payments and pairs months", () => {
    const r = buildPreviewRow(row("1.9.2026", "אלי", "אורי", "", "3830", "3447+383", "מאי ונובמבר 26", "טופל", ""), 3, mapping, opts)!;
    expect(r.payments).toEqual([
      { amountAgorot: 344700, month: "2026-05-01" },
      { amountAgorot: 38300, month: "2026-11-01" },
    ]);
    expect(r.issues.some((i) => i.kind === "split_amounts")).toBe(true);
  });
  it("raises requested to the received total when received > requested", () => {
    const r = buildPreviewRow(row("1.7.2026", "קייטנה", "אורי", "", 1088, 1707.18, "", "", ""), 4, mapping, opts)!;
    expect(r.requestedAgorot).toBe(170718);
    expect(r.issues.map((i) => i.kind)).toContain("received_gt_requested");
    expect(r.issues.map((i) => i.kind)).toContain("unknown_month");
    expect(r.status).toBe("paid");
  });
  it("downgrades 'handled' without a received amount to in_review", () => {
    const r = buildPreviewRow(row("1.7.2026", "אלי", "אורי", "", 1450, "", "", "טופל", ""), 5, mapping, opts)!;
    expect(r.status).toBe("in_review");
    expect(r.issues.map((i) => i.kind)).toContain("status_without_amount");
  });
  it("blocks rows without date or amount, and flags suspicious dates", () => {
    const noDate = buildPreviewRow(row("", "אלי", "אורי", "", 100, "", "", "", ""), 6, mapping, opts)!;
    expect(noDate.include).toBe(false);
    expect(isRowImportable(noDate)).toBe(false);
    const noAmount = buildPreviewRow(row("1.7.2026", "אלי", "אורי", "", "", "", "", "", ""), 7, mapping, opts)!;
    expect(noAmount.issues.map((i) => i.kind)).toContain("missing_amount");
    const odd = buildPreviewRow(row("6.1.2005", "אלי", "אורי", "", 100, "", "", "", ""), 8, mapping, opts)!;
    expect(odd.issues.map((i) => i.kind)).toContain("suspicious_date");
  });
  it("uses the user's status mapping", () => {
    const r = buildPreviewRow(row("1.7.2026", "אלי", "אורי", "", 100, "", "", "מחכה לתשובה", ""), 9, mapping, { todayIso: TODAY, statusMap: { "מחכה לתשובה": "submitted" } })!;
    expect(r.status).toBe("submitted");
  });
  it("skips fully empty rows", () => {
    expect(buildPreviewRow(row("", null, "", "", "", "", "", "", ""), 10, mapping, opts)).toBeNull();
  });
});

describe("preview helpers", () => {
  it("collects distinct statuses and summarises", () => {
    const rows: Cell[][] = [
      row("1.10.2026", "א", "ב", "", 100, "", "", "טופל", ""),
      row("1.10.2026", "א", "ב", "", 100, 100, "10/26", "טופל", ""),
      row("", "א", "ב", "", 100, "", "", "להגיש שוב", ""),
    ];
    const texts = collectStatusTexts(rows, mapping);
    expect(texts.find((t) => t.text === "טופל")?.count).toBe(2);
    expect(texts.find((t) => t.text === "להגיש שוב")?.guess).toBe("needs_completion");
    const sum = summarizePreview(buildPreview(rows, 2, mapping, opts));
    expect(sum).toMatchObject({ total: 3, importable: 2, blocked: 1, payments: 1 });
  });
});
