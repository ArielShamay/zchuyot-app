import { describe, expect, it } from "vitest";
import { splitScripts, visualRtl } from "./bidi";

// Visual strings below are written as the characters appear from LEFT to RIGHT on the page.
describe("visualRtl", () => {
  it("returns empty for empty input and keeps pure LTR text", () => {
    expect(visualRtl("")).toBe("");
    expect(visualRtl("12.50")).toBe("12.50");
    expect(visualRtl("abc 123")).toBe("abc 123");
  });

  it("reverses a Hebrew word and the word order of a Hebrew phrase", () => {
    expect(visualRtl("שלום")).toBe("םולש");
    expect(visualRtl("סל הגשה")).toBe("השגה לס");
  });

  it("keeps numbers, dates and amounts LTR inside Hebrew text, placing them at the left for a trailing number", () => {
    expect(visualRtl("סכום 1,234.50")).toBe("1,234.50 םוכס");
    expect(visualRtl("תאריך 05.03.2026")).toBe("05.03.2026 ךיראת");
    expect(visualRtl("חודש 2026-11")).toBe("2026-11 שדוח");
  });

  it("keeps two numbers separated by a neutral in RTL order after Hebrew, but Latin-led codes stay LTR", () => {
    expect(visualRtl("ב 23.06.2026 · 2 קבלות")).toBe("תולבק 2 · 23.06.2026 ב");
    expect(visualRtl("מספר A-10234")).toBe("A-10234 רפסמ");
  });

  it("draws the shekel sign with the Hebrew font", () => {
    expect(splitScripts("1,280.00 ₪")).toEqual([
      { text: "1,280.00 ", hebrew: false },
      { text: "₪", hebrew: true },
    ]);
  });

  it("handles the submission title: dashes and spaces follow the RTL base around a trailing month number", () => {
    expect(visualRtl("סל הגשה — ספק — 2026-11")).toBe("2026-11 — קפס — השגה לס");
  });

  it("keeps a leading number at the right end", () => {
    expect(visualRtl("12 קבלות")).toBe("תולבק 12");
  });

  it("keeps a minus sign attached to its number", () => {
    expect(visualRtl("יתרה -10.50")).toBe("-10.50 הרתי");
  });

  it("keeps Latin words LTR and orders them within the RTL line", () => {
    expect(visualRtl("מרפאת Dr Cohen בתל אביב")).toBe("ביבא לתב Dr Cohen תאפרמ");
  });

  it("mirrors brackets inside RTL runs", () => {
    expect(visualRtl("(אבג)")).toBe("(גבא)");
  });

  it("keeps nikud attached to its base letter when reversing", () => {
    expect(visualRtl("שָׁלוֹם")).toBe("םוֹלשָׁ");
  });
});

describe("splitScripts", () => {
  it("separates Hebrew from other characters", () => {
    expect(splitScripts("2026-11 — קפס")).toEqual([
      { text: "2026-11 — ", hebrew: false },
      { text: "קפס", hebrew: true },
    ]);
  });
});
