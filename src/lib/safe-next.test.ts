import { describe, expect, it } from "vitest";
import { safeNext } from "./safe-next";

describe("safeNext", () => {
  it("keeps safe relative paths with query", () => {
    expect(safeNext("/invite?token=abc")).toBe("/invite?token=abc");
    expect(safeNext("/receipts")).toBe("/receipts");
  });
  it("rejects open redirects", () => {
    for (const bad of ["//evil.com", "https://evil.com", "/\\evil.com", "/\\/evil.com", "javascript:alert(1)", "evil", "/a\nb", "", null, undefined]) {
      expect(safeNext(bad as string | null)).toBe("/");
    }
  });
  it("uses the fallback", () => {
    expect(safeNext("//x", "/onboarding")).toBe("/onboarding");
  });
});
