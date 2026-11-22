import { and, asc, eq, sql } from "drizzle-orm";
import { assertOwned, assertWrite, db, defined, first, schema, type TenantContext } from "./_shared";
import { conflict } from "./errors";

const { providers: P, approvals: A } = schema;

export type ProviderInput = Omit<
  typeof P.$inferInsert,
  "id" | "householdId" | "createdAt" | "updatedAt" | "learnedRateAgorot" | "learnedRateConfirmedAt"
>;
export type ApprovalInput = Omit<typeof A.$inferInsert, "id" | "householdId" | "createdAt" | "updatedAt">;

export async function listProviders(ctx: TenantContext, opts: { activeOnly?: boolean; kind?: (typeof P.$inferSelect)["kind"] } = {}) {
  const conds = [eq(P.householdId, ctx.householdId)];
  if (opts.activeOnly) conds.push(eq(P.isActive, true));
  if (opts.kind) conds.push(eq(P.kind, opts.kind));
  return db.select().from(P).where(and(...conds)).orderBy(asc(P.name));
}

export async function getProvider(ctx: TenantContext, id: string) {
  const rows = await db.select().from(P).where(and(eq(P.id, id), eq(P.householdId, ctx.householdId))).limit(1);
  return rows[0] ?? null;
}

export async function createProvider(ctx: TenantContext, input: ProviderInput) {
  assertWrite(ctx);
  const [row] = await db.insert(P).values({ ...input, householdId: ctx.householdId }).returning();
  return row;
}

export async function updateProvider(ctx: TenantContext, id: string, input: Partial<ProviderInput>) {
  assertWrite(ctx);
  const [row] = await db
    .update(P)
    .set({ ...defined(input), updatedAt: new Date() })
    .where(and(eq(P.id, id), eq(P.householdId, ctx.householdId)))
    .returning();
  return first(row ? [row] : [], "הספק");
}

export async function setProviderActive(ctx: TenantContext, id: string, isActive: boolean) {
  return updateProvider(ctx, id, { isActive });
}

/** Stores the user-confirmed learned per-unit rate (null clears it). */
export async function setProviderLearnedRate(ctx: TenantContext, id: string, rateAgorot: number | null, confirmedAt: Date = new Date()) {
  assertWrite(ctx);
  const [row] = await db
    .update(P)
    .set({ learnedRateAgorot: rateAgorot, learnedRateConfirmedAt: rateAgorot === null ? null : confirmedAt, updatedAt: new Date() })
    .where(and(eq(P.id, id), eq(P.householdId, ctx.householdId)))
    .returning();
  return first(row ? [row] : [], "הספק");
}

export async function deleteProvider(ctx: TenantContext, id: string): Promise<void> {
  assertWrite(ctx);
  await db.transaction(async (tx) => {
    const used = await tx
      .select({ n: sql<number>`count(*)`.mapWith(Number) })
      .from(schema.expenses)
      .where(and(eq(schema.expenses.providerId, id), eq(schema.expenses.householdId, ctx.householdId)));
    if (used[0].n > 0) throw conflict("יש קבלות שמשויכות לספק הזה. אפשר להסתיר אותו במקום למחוק.");
    const del = await tx.delete(P).where(and(eq(P.id, id), eq(P.householdId, ctx.householdId))).returning({ id: P.id });
    first(del, "הספק");
  });
}

// ---------------- approvals (התחייבויות) ----------------

export async function listApprovals(ctx: TenantContext, opts: { status?: (typeof A.$inferSelect)["status"]; providerId?: string; familyMemberId?: string } = {}) {
  const conds = [eq(A.householdId, ctx.householdId)];
  if (opts.status) conds.push(eq(A.status, opts.status));
  if (opts.providerId) conds.push(eq(A.providerId, opts.providerId));
  if (opts.familyMemberId) conds.push(eq(A.familyMemberId, opts.familyMemberId));
  return db.select().from(A).where(and(...conds)).orderBy(asc(A.validUntil));
}

export async function getApproval(ctx: TenantContext, id: string) {
  const rows = await db.select().from(A).where(and(eq(A.id, id), eq(A.householdId, ctx.householdId))).limit(1);
  return rows[0] ?? null;
}

export async function createApproval(ctx: TenantContext, input: ApprovalInput) {
  assertWrite(ctx);
  return db.transaction(async (tx) => {
    await assertOwned(tx, ctx, schema.providers, input.providerId, "הספק");
    await assertOwned(tx, ctx, schema.familyMembers, input.familyMemberId, "בן המשפחה");
    const [row] = await tx.insert(A).values({ ...input, householdId: ctx.householdId }).returning();
    return row;
  });
}

export async function updateApproval(ctx: TenantContext, id: string, input: Partial<ApprovalInput>) {
  assertWrite(ctx);
  return db.transaction(async (tx) => {
    await assertOwned(tx, ctx, schema.providers, input.providerId, "הספק");
    await assertOwned(tx, ctx, schema.familyMembers, input.familyMemberId, "בן המשפחה");
    const [row] = await tx
      .update(A)
      .set({ ...defined(input), updatedAt: new Date() })
      .where(and(eq(A.id, id), eq(A.householdId, ctx.householdId)))
      .returning();
    return first(row ? [row] : [], "האישור");
  });
}

export async function deleteApproval(ctx: TenantContext, id: string): Promise<void> {
  assertWrite(ctx);
  const del = await db.delete(A).where(and(eq(A.id, id), eq(A.householdId, ctx.householdId))).returning({ id: A.id });
  first(del, "האישור");
}

/** Units and amount used under an approval (expenses of the same entitlement/provider/member inside its validity). */
export async function getApprovalUsage(ctx: TenantContext, id: string) {
  const a = await getApproval(ctx, id);
  if (!a) return null;
  const E = schema.expenses;
  const conds = [eq(E.householdId, ctx.householdId), eq(E.entitlementId, a.entitlementId), sql`${E.status} <> 'rejected'`, sql`${E.status} <> 'not_for_submission'`];
  if (a.providerId) conds.push(eq(E.providerId, a.providerId));
  if (a.familyMemberId) conds.push(eq(E.familyMemberId, a.familyMemberId));
  if (a.issuedAt) conds.push(sql`${E.serviceDate} >= ${a.issuedAt}`);
  if (a.validUntil) conds.push(sql`${E.serviceDate} <= ${a.validUntil}`);
  const [r] = await db
    .select({
      units: sql<number>`coalesce(sum(${E.units}),0)`.mapWith(Number),
      amount: sql<number>`coalesce(sum(${E.amountPaidAgorot}),0)`.mapWith(Number),
    })
    .from(E)
    .where(and(...conds));
  return {
    approval: a,
    usedUnits: r.units,
    usedAmountAgorot: r.amount,
    remainingUnits: a.quotaUnits === null ? null : Math.max(0, a.quotaUnits - r.units),
  };
}
