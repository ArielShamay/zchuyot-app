import { and, asc, eq, sql } from "drizzle-orm";
import { assertWrite, audit, db, defined, first, schema, type TenantContext } from "./_shared";
import { conflict } from "./errors";

const { eligibilityProfiles: P, familyMembers: F } = schema;

export type ProfileInput = Partial<Omit<typeof P.$inferInsert, "id" | "householdId" | "createdAt" | "updatedAt">>;
export type FamilyMemberInput = Omit<typeof F.$inferInsert, "id" | "householdId" | "createdAt" | "updatedAt">;

/** The household's eligibility profile (one per household) or null. */
export async function getEligibilityProfile(ctx: TenantContext) {
  const rows = await db.select().from(P).where(eq(P.householdId, ctx.householdId)).limit(1);
  return rows[0] ?? null;
}

export async function upsertEligibilityProfile(ctx: TenantContext, input: ProfileInput) {
  assertWrite(ctx);
  const values = defined(input);
  const [row] = await db
    .insert(P)
    .values({ ...values, householdId: ctx.householdId })
    .onConflictDoUpdate({ target: P.householdId, set: { ...values, updatedAt: new Date() } })
    .returning();
  return row;
}

export async function listFamilyMembers(ctx: TenantContext, opts: { includeInactive?: boolean } = {}) {
  const conds = [eq(F.householdId, ctx.householdId)];
  if (!opts.includeInactive) conds.push(eq(F.isActive, true));
  return db.select().from(F).where(and(...conds)).orderBy(asc(F.createdAt));
}

export async function getFamilyMember(ctx: TenantContext, id: string) {
  const rows = await db.select().from(F).where(and(eq(F.id, id), eq(F.householdId, ctx.householdId))).limit(1);
  return rows[0] ?? null;
}

export async function createFamilyMember(ctx: TenantContext, input: FamilyMemberInput) {
  assertWrite(ctx);
  const [row] = await db.insert(F).values({ ...input, householdId: ctx.householdId }).returning();
  return row;
}

export async function updateFamilyMember(ctx: TenantContext, id: string, input: Partial<FamilyMemberInput>) {
  assertWrite(ctx);
  const [row] = await db
    .update(F)
    .set({ ...defined(input), updatedAt: new Date() })
    .where(and(eq(F.id, id), eq(F.householdId, ctx.householdId)))
    .returning();
  return first(row ? [row] : [], "בן המשפחה");
}

export async function setFamilyMemberActive(ctx: TenantContext, id: string, isActive: boolean) {
  return updateFamilyMember(ctx, id, { isActive });
}

/** Deletes a family member that has no expenses (otherwise deactivate instead). */
export async function deleteFamilyMember(ctx: TenantContext, id: string): Promise<void> {
  assertWrite(ctx);
  await db.transaction(async (tx) => {
    const used = await tx
      .select({ n: sql<number>`count(*)`.mapWith(Number) })
      .from(schema.expenses)
      .where(and(eq(schema.expenses.familyMemberId, id), eq(schema.expenses.householdId, ctx.householdId)));
    if (used[0].n > 0) throw conflict("יש הוצאות שמשויכות לבן המשפחה הזה. אפשר להסתיר אותו במקום למחוק.");
    const del = await tx.delete(F).where(and(eq(F.id, id), eq(F.householdId, ctx.householdId))).returning({ id: F.id });
    first(del, "בן המשפחה");
    await audit(tx, ctx, "delete", "family_member", id, null, null);
  });
}

/** Makes sure the account holder exists as a family member with relation "self". */
export async function ensureSelfMember(ctx: TenantContext, name: string) {
  const existing = await db.select().from(F).where(and(eq(F.householdId, ctx.householdId), eq(F.relation, "self"))).limit(1);
  if (existing[0]) return existing[0];
  return createFamilyMember(ctx, { name, relation: "self", isActive: true });
}
