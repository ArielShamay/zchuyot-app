import { afterEach, describe, expect, it } from "vitest";
import {
  clientIp,
  DEMO_ACCOUNT_LOCKED,
  DEMO_ADMIN_READ_ONLY,
  DEMO_EMAIL,
  DEMO_USER_ID,
  demoAuthViolation,
  demoPassword,
  isDemoModeEnabled,
  isDemoSessionBlockedPath,
  isDemoUser,
  maskEmail,
  maskName,
  REGISTRATION_CLOSED,
} from "./demo";

const ORIGINAL = process.env.DEMO_MODE;
afterEach(() => {
  if (ORIGINAL === undefined) delete process.env.DEMO_MODE;
  else process.env.DEMO_MODE = ORIGINAL;
});

describe("email / name masking", () => {
  it("keeps the first letter and the domain only", () => {
    expect(maskEmail("avi.cohen@gmail.com")).toBe("a***@gmail.com");
    expect(maskEmail("x@y.co.il")).toBe("x***@y.co.il");
  });
  it("never leaks something that is not an email", () => {
    expect(maskEmail("no-at-sign")).toBe("***");
    expect(maskEmail("@domain.com")).toBe("***");
    expect(maskEmail("trailing@")).toBe("***");
    expect(maskEmail("")).toBe("***");
  });
  it("reduces names to initials", () => {
    expect(maskName("אבי כהן")).toBe("א. כ.");
    expect(maskName("  Dana   Levi Ron Extra ")).toBe("D. L. R.");
    expect(maskName("")).toBe("***");
  });
});

describe("demo flag and identity", () => {
  it("DEMO_MODE defaults to off", () => {
    delete process.env.DEMO_MODE;
    expect(isDemoModeEnabled()).toBe(false);
    process.env.DEMO_MODE = "false";
    expect(isDemoModeEnabled()).toBe(false);
    process.env.DEMO_MODE = "true";
    expect(isDemoModeEnabled()).toBe(true);
  });
  it("recognises the demo user by fixed id or e-mail (case-insensitive)", () => {
    expect(isDemoUser({ id: DEMO_USER_ID })).toBe(true);
    expect(isDemoUser({ email: " Demo@Zchuyot.App " })).toBe(true);
    expect(isDemoUser({ id: "u1", email: "someone@x.com" })).toBe(false);
    expect(isDemoUser(null)).toBe(false);
  });
  it("derives a strong, stable password from the secret", () => {
    const p = demoPassword();
    expect(p).toBe(demoPassword());
    expect(p.length).toBeGreaterThan(40);
    expect(p).toMatch(/[A-Z]/);
    expect(p).toMatch(/[a-z]/);
  });
  it("on Vercel trusts only x-vercel-forwarded-for", () => {
    const env = { VERCEL: "1" };
    expect(clientIp(new Headers({ "x-vercel-forwarded-for": "5.6.7.8", "x-real-ip": "9.9.9.9", "x-forwarded-for": "1.2.3.4" }), env)).toBe("5.6.7.8");
    expect(clientIp(new Headers({ "x-real-ip": "9.9.9.9", "x-forwarded-for": "1.2.3.4" }), env)).toBe("shared");
  });
  it("off Vercel uses x-real-ip only with TRUST_PROXY=true, never x-forwarded-for", () => {
    const h = new Headers({ "x-real-ip": "9.9.9.9", "x-forwarded-for": "1.2.3.4", "x-vercel-forwarded-for": "5.6.7.8" });
    expect(clientIp(h, { TRUST_PROXY: "true" })).toBe("9.9.9.9");
    expect(clientIp(new Headers({ "x-forwarded-for": "1.2.3.4" }), { TRUST_PROXY: "true" })).toBe("shared");
    expect(clientIp(h, {})).toBe("shared");
    expect(clientIp(h, { TRUST_PROXY: "1" })).toBe("shared");
  });
});

describe("Better Auth endpoint policy", () => {
  it("refuses sign-up in demo mode", () => {
    expect(demoAuthViolation({ path: "/sign-up/email", body: { email: "a@b.com" }, demoMode: true })).toEqual({ code: "SIGN_UP_DISABLED", message: REGISTRATION_CLOSED });
  });
  it("allows sign-up when demo mode is off (except for the demo address)", () => {
    expect(demoAuthViolation({ path: "/sign-up/email", body: { email: "a@b.com" }, demoMode: false })).toBeNull();
    expect(demoAuthViolation({ path: "/sign-up/email", body: { email: DEMO_EMAIL }, demoMode: false })?.code).toBe("DEMO_ACCOUNT_LOCKED");
  });
  it("still lets existing users sign in", () => {
    expect(demoAuthViolation({ path: "/sign-in/email", body: { email: "a@b.com" }, demoMode: true })).toBeNull();
    expect(demoAuthViolation({ path: "/sign-in/email", body: { email: DEMO_EMAIL }, demoMode: true })).toBeNull();
  });
  it("never sends reset mails / OTPs for the demo address", () => {
    for (const path of ["/forget-password", "/request-password-reset", "/email-otp/send-verification-otp", "/sign-in/email-otp"]) {
      expect(demoAuthViolation({ path, body: { email: DEMO_EMAIL }, demoMode: true })).toEqual({ code: "DEMO_ACCOUNT_LOCKED", message: DEMO_ACCOUNT_LOCKED });
    }
  });
  it("blocks the admin API and account changes for a demo session only", () => {
    expect(isDemoSessionBlockedPath("/admin/set-role")).toBe(true);
    expect(isDemoSessionBlockedPath("/admin/list-users")).toBe(true);
    expect(isDemoSessionBlockedPath("/change-password")).toBe(true);
    expect(isDemoSessionBlockedPath("/delete-user")).toBe(true);
    expect(isDemoSessionBlockedPath("/get-session")).toBe(false);
    expect(demoAuthViolation({ path: "/admin/ban-user", body: {}, demoMode: true, actorIsDemo: true })).toEqual({ code: "DEMO_ADMIN_READ_ONLY", message: DEMO_ADMIN_READ_ONLY });
    expect(demoAuthViolation({ path: "/change-email", body: {}, demoMode: true, actorIsDemo: true })?.code).toBe("DEMO_ACCOUNT_LOCKED");
    expect(demoAuthViolation({ path: "/admin/ban-user", body: {}, demoMode: true, actorIsDemo: false })).toBeNull();
    // the shared demo account cannot be renamed (the name is shown to every visitor)
    expect(isDemoSessionBlockedPath("/update-user")).toBe(true);
    expect(demoAuthViolation({ path: "/update-user", body: { name: "x" }, demoMode: true, actorIsDemo: true })?.code).toBe("DEMO_ACCOUNT_LOCKED");
    expect(demoAuthViolation({ path: "/update-user", body: { name: "x" }, demoMode: true, actorIsDemo: false })).toBeNull();
  });
});
