import { describe, expect, it } from "vitest";
import { heAuthError, RATE_LIMITED_MESSAGE, RATE_LIMITED_OTP_MESSAGE } from "./auth-errors";

describe("heAuthError rate limiting", () => {
  it("maps HTTP 429 to a clear Hebrew message", () => {
    expect(heAuthError({ status: 429 })).toBe(RATE_LIMITED_MESSAGE);
    expect(heAuthError({ status: 429, message: "Too many requests" })).toMatch(/בעוד דקה/);
  });
  it("maps TOO_MANY_REQUESTS code too", () => {
    expect(heAuthError({ code: "TOO_MANY_REQUESTS" })).toBe(RATE_LIMITED_MESSAGE);
  });
  it("uses the code-request wording in the OTP context", () => {
    expect(heAuthError({ status: 429 }, "otp")).toBe("אפשר לבקש קוד חדש בעוד דקה.");
    expect(RATE_LIMITED_OTP_MESSAGE).toBe("אפשר לבקש קוד חדש בעוד דקה.");
  });
  it("keeps existing mappings and the generic fallback", () => {
    expect(heAuthError({ code: "INVALID_OTP" })).toMatch(/הקוד לא נכון/);
    expect(heAuthError({ code: "NOPE" })).toMatch(/משהו השתבש/);
    expect(heAuthError(null)).toMatch(/משהו השתבש/);
  });
});
