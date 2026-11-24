import { describe, expect, it } from "vitest";
import { googleOnlyViolation, isGoogleOnly, isInviteLinkOnly } from "./auth-mode";

const google = { GOOGLE_CLIENT_ID: "id.apps.googleusercontent.com", GOOGLE_CLIENT_SECRET: "s3cret" };

describe("isGoogleOnly", () => {
  it("is on only when the flag is set AND Google is configured", () => {
    expect(isGoogleOnly({ ...google, AUTH_GOOGLE_ONLY: "true" })).toBe(true);
    expect(isGoogleOnly({ ...google, AUTH_GOOGLE_ONLY: "1" })).toBe(true);
  });

  it.each([
    {},
    { AUTH_GOOGLE_ONLY: "true" }, // no Google keys: never lock everyone out
    { ...google },
    { ...google, AUTH_GOOGLE_ONLY: "false" },
    { GOOGLE_CLIENT_ID: "id", AUTH_GOOGLE_ONLY: "true" },
  ])("is off for %o", (raw) => {
    expect(isGoogleOnly(raw)).toBe(false);
  });
});

describe("googleOnlyViolation", () => {
  const on = { googleOnly: true };

  it.each([
    "/sign-up/email",
    "/sign-in/email",
    "/sign-in/email-otp",
    "/email-otp/send-verification-otp",
    "/email-otp/verify-email",
    "/forget-password",
    "/request-password-reset",
    "/reset-password",
    "/email-otp/request-password-reset",
    "/email-otp/request-email-change",
    "/email-otp/change-email",
    "/email-otp/some-future-endpoint",
    "/forget-password/email-otp",
  ])("refuses %s", (path) => {
    expect(googleOnlyViolation({ ...on, path, body: { email: "someone@example.com" } })).toBe(true);
  });

  it("lets the server-side demo login through", () => {
    expect(googleOnlyViolation({ ...on, path: "/sign-in/email", body: { email: "demo@zchuyot.app", password: "x" } })).toBe(false);
    expect(googleOnlyViolation({ ...on, path: "/sign-in/email", body: { email: " DEMO@zchuyot.app " } })).toBe(false);
  });

  it("never opens other email endpoints for the demo address", () => {
    expect(googleOnlyViolation({ ...on, path: "/sign-up/email", body: { email: "demo@zchuyot.app" } })).toBe(true);
    expect(googleOnlyViolation({ ...on, path: "/forget-password", body: { email: "demo@zchuyot.app" } })).toBe(true);
  });

  it("leaves Google, sessions and sign-out alone", () => {
    for (const path of ["/sign-in/social", "/callback/google", "/get-session", "/sign-out", "/update-user", "/list-sessions"]) {
      expect(googleOnlyViolation({ ...on, path, body: {} })).toBe(false);
    }
  });

  it("does nothing when the mode is off", () => {
    expect(googleOnlyViolation({ googleOnly: false, path: "/sign-in/email", body: { email: "a@b.co" } })).toBe(false);
  });
});

describe("isInviteLinkOnly", () => {
  it("shares a link instead of e-mailing in Google-only mode", () => {
    expect(isInviteLinkOnly({ ...google, AUTH_GOOGLE_ONLY: "true", SMTP_HOST: "smtp.example.com" })).toBe(true);
    expect(isInviteLinkOnly({})).toBe(false);
    expect(isInviteLinkOnly({ SMTP_HOST: "smtp.example.com" })).toBe(false);
  });
});
