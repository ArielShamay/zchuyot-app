import { describe, expect, it, vi } from "vitest";
import { accountLinking, blockUnverifiedCredentialLink, buildSocialProviders, isGoogleAuthEnabled, type LinkGuardDeps } from "./google-auth";

describe("Google sign-in config", () => {
  it("registers Google only when both env vars are set", () => {
    const providers = buildSocialProviders({ GOOGLE_CLIENT_ID: "id.apps.googleusercontent.com", GOOGLE_CLIENT_SECRET: "s3cret" });
    expect(providers).toEqual({
      google: { clientId: "id.apps.googleusercontent.com", clientSecret: "s3cret", prompt: "select_account" },
    });
    expect(isGoogleAuthEnabled({ GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "s3cret" })).toBe(true);
  });

  it.each([
    {},
    { GOOGLE_CLIENT_ID: "id" },
    { GOOGLE_CLIENT_SECRET: "s3cret" },
    { GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "s3cret" },
    { GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "   " },
  ])("is disabled for %o", (raw) => {
    expect(buildSocialProviders(raw)).toEqual({});
    expect(isGoogleAuthEnabled(raw)).toBe(false);
  });

  it("trims the values", () => {
    expect(buildSocialProviders({ GOOGLE_CLIENT_ID: " id ", GOOGLE_CLIENT_SECRET: " s " })).toMatchObject({
      google: { clientId: "id", clientSecret: "s" },
    });
  });

  it("enables linking without trusting Google blindly (relies on its email_verified claim)", () => {
    expect(accountLinking).toEqual({ enabled: true });
    expect(accountLinking).not.toHaveProperty("trustedProviders");
  });
});

describe("blockUnverifiedCredentialLink (account.create.before guard)", () => {
  function deps(user: { emailVerified: boolean } | null, hasPassword: boolean) {
    return {
      findUser: vi.fn<LinkGuardDeps["findUser"]>(async () => user),
      hasCredentialAccount: vi.fn<LinkGuardDeps["hasCredentialAccount"]>(async () => hasPassword),
    };
  }
  const google = { providerId: "google", userId: "u1" };

  it("blocks linking Google to an unverified user that has a password (takeover attempt)", async () => {
    const d = deps({ emailVerified: false }, true);
    expect(await blockUnverifiedCredentialLink(google, d)).toBe(true);
    expect(d.findUser).toHaveBeenCalledWith("u1");
    expect(d.hasCredentialAccount).toHaveBeenCalledWith("u1");
  });

  it("allows linking Google to a verified email+password user", async () => {
    const d = deps({ emailVerified: true }, true);
    expect(await blockUnverifiedCredentialLink(google, d)).toBe(false);
    expect(d.hasCredentialAccount).not.toHaveBeenCalled();
  });

  it("allows a brand-new Google user (row not visible yet, or no password)", async () => {
    expect(await blockUnverifiedCredentialLink(google, deps(null, false))).toBe(false);
    expect(await blockUnverifiedCredentialLink(google, deps({ emailVerified: false }, false))).toBe(false);
  });

  it("never blocks the credential (email+password) account itself", async () => {
    const d = deps({ emailVerified: false }, true);
    expect(await blockUnverifiedCredentialLink({ providerId: "credential", userId: "u1" }, d)).toBe(false);
    expect(d.findUser).not.toHaveBeenCalled();
  });
});
