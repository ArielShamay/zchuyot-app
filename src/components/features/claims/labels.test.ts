import { describe, expect, it } from "vitest";
import { CLAIM_SECTIONS, daysSince, isoOf, periodText, sectionOf } from "./labels";
import { claimStatuses } from "@/components/shared/status";

describe("claim list sections", () => {
  it("places every status in exactly one user-language section", () => {
    for (const s of claimStatuses) expect(CLAIM_SECTIONS).toContain(sectionOf(s));
  });
  it("groups statuses by what the person needs to do", () => {
    expect(sectionOf("draft")).toBe("action");
    expect(sectionOf("needs_completion")).toBe("action");
    expect(sectionOf("partially_paid")).toBe("action");
    expect(sectionOf("submitted")).toBe("waiting");
    expect(sectionOf("approved")).toBe("waiting");
    expect(sectionOf("paid")).toBe("done");
    expect(sectionOf("closed")).toBe("done");
  });
});

describe("helpers", () => {
  it("formats YYYY-MM period labels and leaves free text alone", () => {
    expect(periodText("2026-10")).toContain("2026");
    expect(periodText("רבעון ראשון")).toBe("רבעון ראשון");
    expect(periodText(null)).toBe("");
  });
  it("counts calendar days", () => {
    expect(daysSince("2026-10-01", new Date("2026-10-11T10:00:00"))).toBe(10);
    expect(isoOf("2026-10-01T00:00:00.000Z")).toBe("2026-10-01");
  });
});
