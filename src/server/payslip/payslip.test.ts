import { describe, expect, it, vi } from "vitest";
import { PDFDocument, StandardFonts } from "pdf-lib";

vi.mock("@/env", () => ({ env: { ANTHROPIC_MODEL: "claude-haiku-5-5", ANTHROPIC_API_KEY: undefined } }));

import type { ClaudeLike } from "@/server/ocr/claude";
import { extractPdfText, parsePayslipPdf } from "./index";
import { detectMonth, fixHebrewOrder, parseAmountToken, parsePayslipText } from "./text";

const rev = (s: string) => [...s].reverse().join("");

// Synthetic fixtures. LOGICAL = code first. VISUAL = whole line reversed token-wise with reversed Hebrew letters.
const LOGICAL = `
תלוש גמלאות לחודש 03/2025
001 תגמול 4,321.50 0.00
008 הפרשים תגמול 0.00 250.25
009 תוספת נצרך 1,100.00 -50.00
015 החזר הוצאות 300.00 0.00
251 ניכוי מס הכנסה 450.10- 0.00
444 סה״כ העברה לבנק 5,221.40
`;

const visualLine = (code: string, label: string, ...amounts: string[]) =>
  [...amounts.slice().reverse(), rev(label), code].join(" ");

const VISUAL = [
  `${rev("תלוש גמלאות לחודש")} 2025/03`,
  visualLine("001", "תגמול", "4,321.50", "0.00"),
  visualLine("008", "הפרשים תגמול", "0.00", "250.25"),
  visualLine("009", "תוספת נצרך", "1,100.00", "-50.00"),
  visualLine("015", "החזר הוצאות", "300.00", "0.00"),
  visualLine("251", "ניכוי מס הכנסה", "450.10-", "0.00"),
  `5,221.40 ${rev("העברה לבנק")}`,
].join("\n");

function expectCanonical(r: ReturnType<typeof parsePayslipText>) {
  expect(r.month).toBe("2025-03");
  expect(r.lines.map((l) => l.code)).toEqual(["001", "008", "009", "015", "251"]);
  const by = Object.fromEntries(r.lines.map((l) => [l.code, l]));
  expect(by["001"]).toMatchObject({ current_agorot: 432150, diff_agorot: 0 });
  expect(by["008"]).toMatchObject({ current_agorot: 0, diff_agorot: 25025 });
  expect(by["009"]).toMatchObject({ current_agorot: 110000, diff_agorot: -5000 });
  expect(by["251"]).toMatchObject({ current_agorot: -45010, diff_agorot: 0 });
  expect(r.bank_transfer_agorot).toBe(522140);
  expect(r.confidence).toBeGreaterThanOrEqual(0.7);
}

describe("parseAmountToken", () => {
  it.each([
    ["1,234.56", 123456],
    ["0.00", 0],
    ["-12.30", -1230],
    ["12.30-", -1230],
    ["(12.30)", -1230],
    ["−12.30", -1230],
    ["7.5", 750],
    ["1,234,567.89", 123456789],
  ])("%s", (tok, expected) => expect(parseAmountToken(tok)).toBe(expected));
  it.each(["001", "abc", "12", "1.2.3", "03/2025", ""])("rejects %s", (tok) => expect(parseAmountToken(tok)).toBeNull());
});

describe("parsePayslipText", () => {
  it("parses logical order (code first)", () => {
    const r = parsePayslipText(LOGICAL);
    expect(r.orientation).toBe("logical");
    expectCanonical(r);
    expect(r.lines.find((l) => l.code === "001")!.label).toBe("תגמול");
  });

  it("parses visual/reversed order (code last, reversed Hebrew)", () => {
    const r = parsePayslipText(VISUAL);
    expect(r.orientation).toBe("visual");
    expectCanonical(r);
    expect(r.lines.find((l) => l.code === "001")!.label).toBe("תגמול");
    expect(r.lines.find((l) => l.code === "015")!.label).toBe("החזר הוצאות");
  });

  it("ignores bidi marks and a shekel sign", () => {
    const r = parsePayslipText(LOGICAL.replace(/^001 תגמול 4,321.50/m, "‏001 תגמול ₪4,321.50").replace("0.00\n008", "0.00‎\n008"));
    expect(r.lines[0]).toMatchObject({ code: "001" });
  });

  it("falls back to a cell-per-line layout using known codes", () => {
    const cells = "001\nתגמול\n4,321.50\n0.00\n008\nהפרשים\n0.00\n250.25\nעמוד 1 מתוך 1 תלוש חודשי לבדיקה";
    const r = parsePayslipText(cells);
    expect(r.lines.map((l) => l.code)).toEqual(["001", "008"]);
    expect(r.lines[1]).toMatchObject({ current_agorot: 0, diff_agorot: 25025 });
  });

  it("returns zero confidence when there is no text layer or nothing recognisable", () => {
    expect(parsePayslipText("")).toMatchObject({ lines: [], confidence: 0 });
    const noise = parsePayslipText("דף מידע כללי ללא טבלה כלל\nכתובת רחוב הדוגמה 12 תל אביב מיקוד 12345");
    expect(noise.lines).toEqual([]);
    expect(noise.confidence).toBe(0);
  });

  it("scores lower when codes are unknown", () => {
    const unknown = parsePayslipText("777 משהו 10.00 0.00\n778 אחר 20.00 0.00\nתלוש לחודש 03/2025 עמוד אחד בלבד");
    expect(unknown.lines).toHaveLength(2);
    expect(unknown.confidence).toBeLessThan(0.7);
  });
});

describe("detectMonth / fixHebrewOrder", () => {
  it("prefers the date next to 'חודש', accepts both orders and month names", () => {
    expect(detectMonth("הופק 12/01/2025 לחודש 03/2025")).toBe("2025-03");
    expect(detectMonth("2024/11")).toBe("2024-11");
    expect(detectMonth("תלוש מרץ 2025")).toBe("2025-03");
    expect(detectMonth("אין תאריך")).toBeUndefined();
  });
  it("re-orients reversed Hebrew and leaves correct Hebrew alone", () => {
    expect(fixHebrewOrder(rev("העברה לבנק"))).toBe("העברה לבנק");
    expect(fixHebrewOrder("העברה לבנק")).toBe("העברה לבנק");
    expect(fixHebrewOrder("ABC")).toBe("ABC");
  });
});

describe("parsePayslipPdf (integration with unpdf)", () => {
  async function pdfWith(lines: string[]): Promise<Uint8Array> {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const page = doc.addPage([600, 800]);
    lines.forEach((l, i) => page.drawText(l, { x: 40, y: 760 - i * 20, size: 12, font }));
    return doc.save();
  }

  it("reads the text layer and parses rows locally without calling Claude", async () => {
    const bytes = await pdfWith([
      "Payslip month 03/2025 benefits statement",
      "001 Compensation 4,321.50 0.00",
      "008 Differences 0.00 250.25",
      "015 Refund 300.00 0.00",
    ]);
    expect(await extractPdfText(bytes)).toContain("4,321.50");
    const create = vi.fn();
    const r = await parsePayslipPdf(bytes, { client: { messages: { create } } as unknown as ClaudeLike });
    expect(r.lines.map((l) => l.code)).toEqual(["001", "008", "015"]);
    expect(r.month).toBe("2025-03");
    expect(r.source).toBe("text");
    expect(create).not.toHaveBeenCalled();
  });

  it("flags needs_ai_fallback when there is no text layer and no Claude", async () => {
    const empty = await (async () => {
      const d = await PDFDocument.create();
      d.addPage();
      return d.save();
    })();
    const r = await parsePayslipPdf(empty, { client: null });
    expect(r).toMatchObject({ lines: [], confidence: 0, needs_ai_fallback: true, source: "text" });
  });

  it("uses the Claude fallback when local parse is weak", async () => {
    const empty = await (async () => {
      const d = await PDFDocument.create();
      d.addPage();
      return d.save();
    })();
    const create = vi.fn(async () => ({
      model: "claude-haiku-5-5",
      stop_reason: "end_turn",
      content: [
        {
          type: "text",
          text: JSON.stringify({
            month: "2025-03",
            lines: [{ code: "001", label: "תגמול", current: 4321.5, diff: null }],
            bank_transfer: 5221.4,
            confidence: 0.95,
          }),
        },
      ],
    }));
    const r = await parsePayslipPdf(empty, { client: { messages: { create } } as unknown as ClaudeLike });
    expect(r.source).toBe("ai");
    expect(r.lines).toEqual([{ code: "001", label: "תגמול", current_agorot: 432150, diff_agorot: 0 }]);
    expect(r.bank_transfer_agorot).toBe(522140);
    expect(r.confidence).toBe(0.85);
    expect(r.needs_ai_fallback).toBe(false);
  });
});
