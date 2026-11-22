import { describe, expect, it } from "vitest";
import { assertPasswordPolicy } from "./password-hook";
import { PASSWORD_ERRORS } from "@/lib/password-policy";

function catchErr(fn: () => void) {
  try {
    fn();
  } catch (e) {
    return e as { statusCode?: number; body?: { message?: string; code?: string } };
  }
  return null;
}

describe("assertPasswordPolicy", () => {
  it("rejects sign-up passwords without an uppercase letter with a Hebrew 400", () => {
    const e = catchErr(() => assertPasswordPolicy("/sign-up/email", { password: "abcdef1" }));
    expect(e?.statusCode).toBe(400);
    expect(e?.body?.message).toBe(PASSWORD_ERRORS.missingUpper);
    expect(e?.body?.code).toBe("PASSWORD_MISSING_UPPERCASE");
  });
  it("checks newPassword on reset and change", () => {
    for (const path of ["/reset-password", "/change-password"]) {
      expect(catchErr(() => assertPasswordPolicy(path, { newPassword: "ABCDEF1" }))?.body?.code).toBe("PASSWORD_MISSING_LOWERCASE");
      expect(catchErr(() => assertPasswordPolicy(path, { newPassword: "Ab1" }))?.body?.code).toBe("PASSWORD_TOO_SHORT");
      expect(catchErr(() => assertPasswordPolicy(path, { newPassword: "Abcdef" }))).toBeNull();
    }
  });
  it("ignores other paths and missing fields", () => {
    expect(catchErr(() => assertPasswordPolicy("/sign-in/email", { password: "x" }))).toBeNull();
    expect(catchErr(() => assertPasswordPolicy("/sign-up/email", {}))).toBeNull();
    expect(catchErr(() => assertPasswordPolicy("/sign-up/email", undefined))).toBeNull();
  });
});
