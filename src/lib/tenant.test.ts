import { describe, expect, it } from "vitest";
import { canWrite } from "./tenant";

describe("canWrite", () => {
  const base = { userId: "u", householdId: "h" };
  it("allows owner and helper_edit", () => {
    expect(canWrite({ ...base, role: "owner" })).toBe(true);
    expect(canWrite({ ...base, role: "helper_edit" })).toBe(true);
  });
  it("rejects helper_view", () => {
    expect(canWrite({ ...base, role: "helper_view" })).toBe(false);
  });
});
