import { and, eq } from "drizzle-orm";
import { assertWrite, db, schema, type TenantContext } from "./_shared";
import { notFound } from "./errors";

const H = schema.householdEntitlements;

export async function listHouseholdEntitlements(ctx: TenantContext) {
  return db.select().from(H).where(eq(H.householdId, ctx.householdId));
}

export async function getHouseholdEntitlement(ctx: TenantContext, entitlementId: string) {
  const rows = await db.select().from(H).where(and(eq(H.householdId, ctx.householdId), eq(H.entitlementId, entitlementId))).limit(1);
  return rows[0] ?? null;
}

/** Marks a catalog entitlement as active / inactive / to check / dismissed, optionally with an annual wallet balance. */
export async function setHouseholdEntitlement(
  ctx: TenantContext,
  entitlementId: string,
  input: { state: (typeof H.$inferSelect)["state"]; walletBalanceAgorot?: number | null; walletYear?: number | null; notes?: string | null },
) {
  assertWrite(ctx);
  const ent = await db.select({ id: schema.entitlements.id }).from(schema.entitlements).where(eq(schema.entitlements.id, entitlementId)).limit(1);
  if (ent.length === 0) throw notFound("הזכות");
  const [row] = await db
    .insert(H)
    .values({ householdId: ctx.householdId, entitlementId, ...input })
    .onConflictDoUpdate({ target: [H.householdId, H.entitlementId], set: { ...input, updatedAt: new Date() } })
    .returning();
  return row;
}
