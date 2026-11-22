import { describe, expect, it } from "vitest";
import { normWs, numbersIn, verifyCitation } from "./citation";

const TEXT = "תעריף\u00a0לטיפול:\n פסיכולוג | 1,707.18 ש״ח למפגש\u200f\nהחזר של 75% מהעלות";

describe("verifyCitation (mirrors catalog/verify.mjs)", () => {
  it("normalises whitespace, nbsp and bidi marks", () => {
    expect(normWs("  א\u00a0ב \n ג\u200f ")).toBe("א ב ג");
  });
  it("extracts numbers without thousands separators", () => {
    expect(numbersIn("1,707.18 ש״ח ו-75%")).toEqual([1707.18, 75]);
  });
  it("accepts a verbatim quote that contains the amount", () => {
    const r = verifyCitation(TEXT, "פסיכולוג |  1,707.18 ש״ח למפגש", 1707.18);
    expect(r).toEqual({ ok: true, quote: "פסיכולוג | 1,707.18 ש״ח למפגש" });
  });
  it("accepts percent amounts", () => {
    expect(verifyCitation(TEXT, "החזר של 75% מהעלות", 75).ok).toBe(true);
  });
  it("accepts a null amount (not published) when the quote is verbatim", () => {
    expect(verifyCitation(TEXT, "החזר של 75% מהעלות", null).ok).toBe(true);
  });
  it("rejects a quote that is not in the snapshot", () => {
    const r = verifyCitation(TEXT, "פסיכולוג | 1,800 ש״ח למפגש", 1800);
    expect(r.ok).toBe(false);
  });
  it("rejects when the amount is not in the quote", () => {
    const r = verifyCitation(TEXT, "פסיכולוג | 1,707.18 ש״ח למפגש", 1700);
    expect(r).toMatchObject({ ok: false });
  });
  it("rejects an empty quote and stitched passages", () => {
    expect(verifyCitation(TEXT, "  ", null).ok).toBe(false);
    expect(verifyCitation(TEXT, "תעריף ... החזר של 75%", 75).ok).toBe(false);
  });
});
