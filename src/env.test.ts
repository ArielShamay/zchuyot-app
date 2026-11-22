import { afterEach, describe, expect, it, vi } from "vitest";
import { checkProductionEnv, type Env } from "./env";

const base = {
  DATABASE_URL: "postgres://u:p@db:5432/z",
  FILE_ENCRYPTION_KEY: "a".repeat(64),
  SMTP_HOST: "smtp.local",
  VAPID_PUBLIC_KEY: "pub",
  VAPID_PRIVATE_KEY: "priv",
} as unknown as Env;
const raw = { BETTER_AUTH_URL: "https://app.example.com" };

describe("checkProductionEnv", () => {
  it("accepts a complete production config without warnings", () => {
    expect(checkProductionEnv(raw, base)).toEqual({ errors: [], warnings: [] });
  });
  it("requires DATABASE_URL, FILE_ENCRYPTION_KEY and an explicit BETTER_AUTH_URL", () => {
    const r = checkProductionEnv({}, { ...base, DATABASE_URL: undefined, FILE_ENCRYPTION_KEY: undefined });
    expect(r.errors.join("\n")).toMatch(/DATABASE_URL/);
    expect(r.errors.join("\n")).toMatch(/FILE_ENCRYPTION_KEY/);
    expect(r.errors.join("\n")).toMatch(/BETTER_AUTH_URL/);
    expect(r.errors).toHaveLength(3);
  });
  it("only warns about missing SMTP / VAPID", () => {
    const r = checkProductionEnv(raw, { ...base, SMTP_HOST: undefined, VAPID_PRIVATE_KEY: undefined });
    expect(r.errors).toEqual([]);
    expect(r.warnings).toHaveLength(2);
  });
});

describe("env loading in production", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });
  it("throws when DATABASE_URL is missing and warns (once) about SMTP/VAPID otherwise", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PHASE", "");
    vi.stubEnv("BETTER_AUTH_SECRET", "x".repeat(40));
    vi.stubEnv("BETTER_AUTH_URL", "https://app.example.com");
    vi.stubEnv("FILE_ENCRYPTION_KEY", "b".repeat(64));
    vi.stubEnv("DATABASE_URL", "");
    vi.stubEnv("SMTP_HOST", "");
    vi.resetModules();
    const mod = await import("./env");
    expect(() => mod.env.NODE_ENV).toThrow(/DATABASE_URL/);

    vi.stubEnv("DATABASE_URL", "postgres://u:p@db:5432/z");
    vi.resetModules();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const mod2 = await import("./env");
    expect(mod2.env.NODE_ENV).toBe("production");
    void mod2.env.SMTP_HOST;
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });
  it("skips the production rules during the build phase", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PHASE", "phase-production-build");
    vi.stubEnv("DATABASE_URL", "");
    vi.stubEnv("FILE_ENCRYPTION_KEY", "");
    vi.stubEnv("BETTER_AUTH_SECRET", "");
    vi.resetModules();
    const mod = await import("./env");
    expect(mod.env.NODE_ENV).toBe("production");
  });
});
