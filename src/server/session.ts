import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { auth, getPrimaryMembership } from "@/server/auth";
import { DEV_ADMIN_EMAIL } from "@/server/dev-admin";
import { isDemoUser } from "@/server/demo";
import type { TenantContext } from "@/lib/tenant";
import type { PlatformRole } from "@/db/schema/enums";

export const getSession = cache(async () => {
  return auth.api.getSession({ headers: await headers() });
});

export type AppSession = {
  user: { id: string; name: string; email: string; role: PlatformRole };
  tenant: TenantContext;
  isDevAdmin: boolean;
  /** The shared public demo account (DEMO_MODE): household sandbox, read-only admin, account details locked. */
  isDemo: boolean;
  /** When this session was created (= when the user last signed in). Used as re-authentication for Google-only users. */
  sessionCreatedAt?: Date;
};

/** Authoritative auth check for server components / actions. Redirects to /login. */
export const requireSession = cache(async (): Promise<AppSession> => {
  const session = await getSession();
  if (!session) redirect("/login");
  const membership = await getPrimaryMembership(session.user.id);
  // Valid session but no household (e.g. a removed helper): /login would loop with the proxy cookie check.
  if (!membership) redirect("/no-household");
  const role = ((session.user as { role?: string }).role ?? "user") as PlatformRole;
  return {
    user: { id: session.user.id, name: session.user.name, email: session.user.email, role },
    tenant: { userId: session.user.id, householdId: membership.householdId, role: membership.role },
    isDevAdmin: process.env.NODE_ENV !== "production" && session.user.email === DEV_ADMIN_EMAIL,
    isDemo: isDemoUser(session.user),
    sessionCreatedAt: new Date(session.session.createdAt),
  };
});

/** /admin/* gate: platform role admin or content_editor. */
export async function requireAdmin(): Promise<AppSession> {
  const s = await requireSession();
  if (s.user.role !== "admin" && s.user.role !== "content_editor") redirect("/");
  // Re-read without the cookie cache: a ban or a role change takes effect immediately for admin access.
  const fresh = await auth.api.getSession({ headers: await headers(), query: { disableCookieCache: true } });
  const role = (fresh?.user as { role?: string } | undefined)?.role;
  if (!fresh || (role !== "admin" && role !== "content_editor")) redirect("/");
  return s;
}

/** Actor for the admin modules (src/server/admin). The demo account is read-only there. */
export function platformActor(s: AppSession): { userId: string; platformRole: string; readOnly: boolean } {
  return { userId: s.user.id, platformRole: s.user.role as string, readOnly: s.isDemo };
}
