/**
 * "Sign in with Google" configuration. Pure (reads only the env object passed in) so it can be unit tested
 * and used by server components without importing the auth instance or the database.
 * Google is enabled only when BOTH GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are set (non-empty).
 */
type RawEnv = Record<string, string | undefined>;

function googleCredentials(raw: RawEnv): { clientId: string; clientSecret: string } | null {
  const clientId = raw.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = raw.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

/** Safe to pass to the client as a boolean (never exposes the id or the secret). */
export function isGoogleAuthEnabled(raw: RawEnv = process.env): boolean {
  return googleCredentials(raw) !== null;
}

/**
 * Better Auth `socialProviders`. Empty when Google is not configured, so /api/auth/sign-in/social rejects it.
 * Google verifies the address itself: Better Auth maps the `email_verified` claim to `user.emailVerified`.
 */
export function buildSocialProviders(raw: RawEnv = process.env) {
  const creds = googleCredentials(raw);
  if (!creds) return {};
  return {
    google: {
      ...creds,
      // Let people pick which Google account to use instead of silently reusing the last one.
      prompt: "select_account" as const,
    },
  };
}

/**
 * Implicit linking: an existing user who signs in with Google (same, Google-verified address) lands in the same
 * account. No `trustedProviders`: Better Auth links only when Google's `email_verified` claim is true, and (1.7
 * default `requireLocalEmailVerified`) only when the local address is verified too. `blockUnverifiedCredentialLink`
 * below enforces the latter in our own code as well.
 */
export const accountLinking = { enabled: true };

export type LinkGuardDeps = {
  findUser: (userId: string) => Promise<{ emailVerified: boolean } | null>;
  hasCredentialAccount: (userId: string) => Promise<boolean>;
};

/**
 * `databaseHooks.account.create.before` guard against pre-registration takeover: someone registers the victim's
 * address with a password (never verified), the victim later signs in with Google, and the attacker's password would
 * keep working on the linked account. Returns true (block: Better Auth answers `unable_to_link_account`) when an OAuth
 * account is about to be attached to an existing, unverified user that already has a password. Brand-new users
 * (created by this same Google sign-in, so no password) and credential accounts are never blocked.
 */
export async function blockUnverifiedCredentialLink(
  account: { providerId: string; userId: string },
  deps: LinkGuardDeps,
): Promise<boolean> {
  if (account.providerId === "credential") return false;
  const user = await deps.findUser(account.userId);
  if (!user || user.emailVerified) return false;
  return deps.hasCredentialAccount(account.userId);
}
