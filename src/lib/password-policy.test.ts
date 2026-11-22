import { describe, expect, it } from "vitest";
import { PASSWORD_ERRORS, PASSWORD_MIN, passwordSchema, validatePassword } from "./password-policy";

describe("validatePassword", () => {
  it("accepts a valid password of exactly the minimum length", () => {
    expect(PASSWORD_MIN).toBe(6);
    expect(validatePassword("Abcdef")).toBeNull();
  });
  it("rejects short passwords first", () => {
    expect(validatePassword("Ab1")).toBe(PASSWORD_ERRORS.tooShort);
    expect(validatePassword("")).toBe(PASSWORD_ERRORS.tooShort);
  });
  it("requires an uppercase English letter", () => {
    expect(validatePassword("abcdef1")).toBe(PASSWORD_ERRORS.missingUpper);
    expect(validatePassword("אבגדהו a")).toBe(PASSWORD_ERRORS.missingUpper);
  });
  it("requires a lowercase English letter", () => {
    expect(validatePassword("ABCDEF1")).toBe(PASSWORD_ERRORS.missingLower);
  });
  it("accepts long passwords with symbols", () => {
    expect(validatePassword("Aa1!" + "x".repeat(40))).toBeNull();
  });
});

describe("passwordSchema", () => {
  it("surfaces the Hebrew message", () => {
    const r = passwordSchema.safeParse("abcdef");
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0].message).toBe(PASSWORD_ERRORS.missingUpper);
    expect(passwordSchema.safeParse("Abcdef").success).toBe(true);
  });
});
