import { describe, expect, it } from "vitest";
import { activeHref } from "@/components/shared/nav-utils";
import { primaryNav, secondaryNav } from "./nav";

describe("nav", () => {
  it("has 4 tabs plus the central add action", () => {
    expect(primaryNav).toHaveLength(5);
    expect(primaryNav.filter((i) => i.kind === "add")).toHaveLength(1);
  });
  it("picks the longest matching prefix", () => {
    const all = [...primaryNav, ...secondaryNav];
    expect(activeHref("/receipts/new", all)).toBe("/receipts/new");
    expect(activeHref("/receipts/123", all)).toBe("/receipts");
    expect(activeHref("/money/payslips/5", all)).toBe("/money/payslips");
    expect(activeHref("/", all)).toBe("/");
  });
});
