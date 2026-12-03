import { headers } from "next/headers";
import { count, desc, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { auth } from "@/server/auth";
import { invalid, notFound } from "@/server/dal/errors";
import { appendAdminAudit } from "./audit";
import { maskName } from "@/server/demo";
import { assertAdminOnly, assertAdminOnlyWrite, isReadOnlyActor, type PlatformActor } from "./guards";
import { checkBanChange, checkRoleChange, PLATFORM_ROLES, type PlatformRoleValue } from "./users-logic";

export type AdminUserRow = {
  id: string;
  name: string;
  email: string;
  role: string;
  banned: boolean;
  createdAt: Date;
  householdCount: number;
};

export async function listUsers(actor: PlatformActor, f: { q?: string } = {}): Promise<AdminUserRow[]> {
  assertAdminOnly(actor);
  const U = schema.user;
  // household count only (no household data): memberships per user.
  const rows = await db
    .select({
      id: U.id,
      name: U.name,
      email: U.email,
      role: U.role,
      banned: U.banned,
      createdAt: U.createdAt,
      householdCount: sql<number>`(select count(*)::int from ${schema.memberships} m where m.user_id = "user"."id")`,
    })
    .from(U)
    .orderBy(desc(U.createdAt));
  // The demo account sees other people only masked ("a***@gmail.com", initials); search runs on the masked values.
  // The read-only (public demo) actor sees only its own row: even masked rows reveal real users' domains and sign-up dates.
  const visible = isReadOnlyActor(actor) ? rows.filter((r) => r.id === actor.userId) : rows;
  const q = f.q?.trim().toLowerCase();
  return q ? visible.filter((r) => `${r.email} ${r.name}`.toLowerCase().includes(q)) : visible;
}

/** Anonymous aggregate only: no emails, no ids. */
export async function getUserAggregates(actor: PlatformActor) {
  if (actor.platformRole !== "admin" && actor.platformRole !== "content_editor") assertAdminOnly(actor);
  const U = schema.user;
  const rows = await db.select({ role: U.role, banned: U.banned, n: count() }).from(U).groupBy(U.role, U.banned);
  const total = rows.reduce((a, r) => a + r.n, 0);
  const byRole: Record<string, number> = {};
  let banned = 0;
  for (const r of rows) {
    byRole[r.role] = (byRole[r.role] ?? 0) + r.n;
    if (r.banned) banned += r.n;
  }
  return { total, byRole, banned };
}

/** id -> display name, for audit trails (admins and content editors; names only). */
export async function getUserLabels(actor: PlatformActor, ids: string[]): Promise<Record<string, string>> {
  if (actor.platformRole !== "admin" && actor.platformRole !== "content_editor") assertAdminOnly(actor);
  const uniq = [...new Set(ids)].filter(Boolean);
  if (uniq.length === 0) return {};
  const rows = await db.select({ id: schema.user.id, name: schema.user.name }).from(schema.user).where(inArray(schema.user.id, uniq));
  const masked = isReadOnlyActor(actor);
  return Object.fromEntries(rows.map((r) => [r.id, masked && r.id !== actor.userId ? maskName(r.name) : r.name]));
}

async function activeAdminCount(): Promise<number> {
  const U = schema.user;
  const [r] = await db.select({ n: count() }).from(U).where(sql`${U.role} = 'admin' and ${U.banned} = false`);
  return r?.n ?? 0;
}

async function loadTarget(userId: string) {
  const [u] = await db.select().from(schema.user).where(eq(schema.user.id, userId)).limit(1);
  if (!u) throw notFound("המשתמש");
  return u;
}

/** Changes the platform role through the Better Auth admin plugin API (uses the caller's session headers). */
export async function changeUserRole(actor: PlatformActor, userId: string, role: string) {
  assertAdminOnlyWrite(actor);
  if (!(PLATFORM_ROLES as readonly string[]).includes(role)) throw invalid("תפקיד לא מוכר.");
  const target = await loadTarget(userId);
  const verdict = checkRoleChange({ actorId: actor.userId, targetId: userId, targetRole: target.role, targetBanned: target.banned, newRole: role as PlatformRoleValue, activeAdmins: await activeAdminCount() });
  if (!verdict.ok) throw invalid(verdict.error);
  await auth.api.setRole({ body: { userId, role: role as PlatformRoleValue }, headers: await headers() });
  await appendAdminAudit({ actorUserId: actor.userId, actorRole: actor.platformRole, action: "user.role", entityType: "user", entityId: userId, before: { role: target.role }, after: { role } });
}

export async function setUserBan(actor: PlatformActor, userId: string, banned: boolean, reason?: string) {
  assertAdminOnlyWrite(actor);
  const target = await loadTarget(userId);
  const verdict = checkBanChange({ actorId: actor.userId, targetId: userId, targetRole: target.role, targetBanned: target.banned, ban: banned, activeAdmins: await activeAdminCount() });
  if (!verdict.ok) throw invalid(verdict.error);
  if (banned) await auth.api.banUser({ body: { userId, banReason: reason?.trim() || undefined }, headers: await headers() });
  else await auth.api.unbanUser({ body: { userId }, headers: await headers() });
  await appendAdminAudit({ actorUserId: actor.userId, actorRole: actor.platformRole, action: banned ? "user.ban" : "user.unban", entityType: "user", entityId: userId, before: { banned: target.banned }, after: { banned, reason: reason?.trim() || null } });
}
