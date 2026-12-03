import { createHash, randomBytes } from "node:crypto";
import { and, asc, desc, eq, gt, isNull } from "drizzle-orm";
import type { MembershipRole } from "@/db/schema/enums";
import { assertOwner, audit, db, first, schema, type TenantContext } from "./_shared";
import { conflict, forbidden, invalid, notFound } from "./errors";

const M = schema.memberships;
const INV = schema.householdInvitations;

export const hashInviteToken = (token: string) => createHash("sha256").update(token).digest("hex");

export async function listMembers(ctx: TenantContext) {
  return db
    .select({ membershipId: M.id, userId: M.userId, role: M.role, expiresAt: M.expiresAt, createdAt: M.createdAt, name: schema.user.name, email: schema.user.email })
    .from(M)
    .innerJoin(schema.user, eq(schema.user.id, M.userId))
    .where(eq(M.householdId, ctx.householdId))
    .orderBy(asc(M.createdAt));
}

/** Owners of the household. Locks the household's membership rows first, so two owners demoting each other at the
 * same moment cannot leave the household with no owner. */
async function ownerCount(tx: typeof db, householdId: string): Promise<number> {
  const rows = await tx.select({ role: M.role }).from(M).where(eq(M.householdId, householdId)).for("update");
  return rows.filter((r) => r.role === "owner").length;
}

/** Owner only. The last owner cannot be demoted. */
export async function updateMemberRole(ctx: TenantContext, membershipId: string, role: MembershipRole) {
  assertOwner(ctx);
  return db.transaction(async (tx) => {
    const before = first(await tx.select().from(M).where(and(eq(M.id, membershipId), eq(M.householdId, ctx.householdId))).limit(1), "החבר");
    if (before.role === "owner" && role !== "owner" && (await ownerCount(tx as unknown as typeof db, ctx.householdId)) <= 1) {
      throw conflict("חייב להישאר לפחות בעלים אחד במשק הבית.");
    }
    const [row] = await tx.update(M).set({ role }).where(and(eq(M.id, membershipId), eq(M.householdId, ctx.householdId))).returning();
    await audit(tx, ctx, "role", "membership", membershipId, { role: before.role, userId: before.userId }, { role, userId: before.userId });
    return row;
  });
}

/** Owner removes a member; any non-last-owner member may remove themselves (leave). */
export async function removeMember(ctx: TenantContext, membershipId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const before = first(await tx.select().from(M).where(and(eq(M.id, membershipId), eq(M.householdId, ctx.householdId))).limit(1), "החבר");
    if (ctx.role !== "owner" && before.userId !== ctx.userId) throw forbidden("רק בעל משק הבית יכול להסיר חברים.");
    if (before.role === "owner" && (await ownerCount(tx as unknown as typeof db, ctx.householdId)) <= 1) {
      throw conflict("אי אפשר להסיר את הבעלים האחרון של משק הבית.");
    }
    await tx.delete(M).where(and(eq(M.id, membershipId), eq(M.householdId, ctx.householdId)));
    await audit(tx, ctx, "remove", "membership", membershipId, { role: before.role, userId: before.userId }, null);
  });
}

export async function listInvitations(ctx: TenantContext, now: Date = new Date()) {
  assertOwner(ctx);
  return db
    .select({ id: INV.id, email: INV.email, role: INV.role, expiresAt: INV.expiresAt, createdAt: INV.createdAt })
    .from(INV)
    .where(and(eq(INV.householdId, ctx.householdId), isNull(INV.acceptedAt), gt(INV.expiresAt, now)))
    .orderBy(desc(INV.createdAt));
}

/** Owner only. Returns the raw token once (only its hash is stored); the caller e-mails the link. */
export async function createInvitation(ctx: TenantContext, input: { email: string; role: Exclude<MembershipRole, "owner">; ttlDays?: number; now?: Date }) {
  assertOwner(ctx);
  const email = input.email.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw invalid("כתובת המייל לא נראית תקינה.");
  const now = input.now ?? new Date();
  const token = randomBytes(32).toString("hex");
  return db.transaction(async (tx) => {
    const [invitation] = await tx
      .insert(INV)
      .values({
        householdId: ctx.householdId,
        email,
        role: input.role,
        tokenHash: hashInviteToken(token),
        expiresAt: new Date(now.getTime() + (input.ttlDays ?? 7) * 86_400_000),
        invitedBy: ctx.userId,
      })
      .returning();
    await audit(tx, ctx, "invite", "membership", invitation.id, null, { email, role: input.role });
    return { invitation: { id: invitation.id, email, role: invitation.role, expiresAt: invitation.expiresAt }, token };
  });
}

export async function revokeInvitation(ctx: TenantContext, id: string): Promise<void> {
  assertOwner(ctx);
  const del = await db.delete(INV).where(and(eq(INV.id, id), eq(INV.householdId, ctx.householdId))).returning({ id: INV.id });
  first(del, "ההזמנה");
}

/**
 * Global operation (the invited user has no context yet): accepts a token for a signed-in user whose e-mail matches.
 */
export async function acceptInvitation(user: { id: string; email: string }, token: string, now: Date = new Date()) {
  return db.transaction(async (tx) => {
    const inv = (await tx.select().from(INV).where(eq(INV.tokenHash, hashInviteToken(token))).limit(1))[0];
    if (!inv) throw notFound("ההזמנה");
    if (inv.acceptedAt) throw conflict("ההזמנה כבר נוצלה.");
    if (inv.expiresAt <= now) throw conflict("תוקף ההזמנה פג. אפשר לבקש הזמנה חדשה.");
    if (inv.email.toLowerCase() !== user.email.trim().toLowerCase()) throw forbidden("ההזמנה נשלחה לכתובת מייל אחרת.");
    const existing = await tx.select().from(M).where(and(eq(M.householdId, inv.householdId), eq(M.userId, user.id))).limit(1);
    if (existing[0]) throw conflict("כבר יש לך גישה למשק הבית הזה.");
    // Atomic claim: of two concurrent accepts only one gets the row (the other aborts before any membership is created).
    const claimed = await tx.update(INV).set({ acceptedAt: now }).where(and(eq(INV.id, inv.id), isNull(INV.acceptedAt))).returning({ id: INV.id });
    if (claimed.length === 0) throw conflict("ההזמנה כבר נוצלה.");
    const [membership] = await tx.insert(M).values({ householdId: inv.householdId, userId: user.id, role: inv.role, invitedBy: inv.invitedBy }).returning();
    await audit(tx, { householdId: inv.householdId, userId: user.id, role: inv.role }, "accept_invite", "membership", membership.id, null, { role: inv.role, email: inv.email });
    return membership;
  });
}
