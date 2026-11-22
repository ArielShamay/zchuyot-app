import { describe, expect, it } from "vitest";
import { badgeCount, homeStatusLine } from "./status-line";

describe("home status line", () => {
  it("is calm and small-number based", () => {
    expect(homeStatusLine(0)).toContain("הכל בסדר");
    expect(homeStatusLine(1)).toContain("דבר אחד");
    expect(homeStatusLine(2)).toBe("יש 2 דברים שכדאי לעשות השבוע. אפשר אחד אחד, בלי לחץ.");
  });
  it("never shows a big number", () => {
    const line = homeStatusLine(12);
    expect(line).not.toMatch(/12/);
    expect(line).toContain("3 דברים");
  });
  it("caps the bell badge at 9+", () => {
    expect(badgeCount(3)).toBe("3");
    expect(badgeCount(9)).toBe("9");
    expect(badgeCount(10)).toBe("9+");
    expect(badgeCount(250)).toBe("9+");
  });
});
