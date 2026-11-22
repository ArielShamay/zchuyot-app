import { afterEach, describe, expect, it, vi } from "vitest";
import { validatePassword } from "@/lib/password-policy";
import { devAdminAllowed, devAdminPassword } from "./dev-admin";

afterEach(() => vi.unstubAllEnvs());

describe("devAdminAllowed", () => {
  it("is true only in non-production with DEV_ADMIN_LOGIN=true", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("DEV_ADMIN_LOGIN", "true");
    expect(devAdminAllowed()).toBe(true);
  });
  it("is false when the flag is off", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("DEV_ADMIN_LOGIN", "false");
    expect(devAdminAllowed()).toBe(false);
  });
  it("is ALWAYS false in production, even with the flag", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("DEV_ADMIN_LOGIN", "true");
    expect(devAdminAllowed()).toBe(false);
  });
});

describe("devAdminPassword", () => {
  it("satisfies the password policy", () => {
    vi.stubEnv("BETTER_AUTH_SECRET", "a".repeat(40));
    expect(validatePassword(devAdminPassword())).toBeNull();
  });
  it("is derived from the secret and stable", () => {
    vi.stubEnv("BETTER_AUTH_SECRET", "a".repeat(40));
    const a = devAdminPassword();
    expect(a).toBe(devAdminPassword());
    vi.stubEnv("BETTER_AUTH_SECRET", "b".repeat(40));
    expect(devAdminPassword()).not.toBe(a);
    expect(a.length).toBeGreaterThanOrEqual(10);
  });
});
