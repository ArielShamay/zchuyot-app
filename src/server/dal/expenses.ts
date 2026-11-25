import { createHash } from "node:crypto";
import { and, asc, desc, eq, gte, inArray, lte, notExists, sql } from "drizzle-orm";
import { assertOwned, assertWrite, audit, db, defined, first, pageOf, schema, type Executor, type Page, type TenantContext } from "./_shared";
import { recomputeClaimTotalsForExpenses } from "./claim-totals";
import { conflict, DomainError } from "./errors";

const E = schema.expenses;

export type ExpenseRow = typeof E.$inferSelect;
export type ExpenseInput = Omit<
  typeof E.$inferInsert,
  | "id"
  | "householdId"
  | "createdAt"
  | "updatedAt"
  | "dedupeHash"
  | "expectedRefundAgorot"
  | "expectedStatus"
  | "expectedExplanationHe"
  | "expectedBreakdown"
>;

export function expenseDedupeHash(e: Pick<ExpenseInput, "providerId" | "familyMemberId" | "serviceDate" | "amountPaidAgorot" | "receiptNumber">): string {
  return createHash("sha256")
    .update([e.providerId, e.familyMemberId, e.serviceDate, e.amountPaidAgorot, (e.receiptNumber ?? "").trim().toLowerCase()].join("|"))
    .digest("hex");
}

export type ExpenseFilter = Page & {
  status?: ExpenseRow["status"] | ExpenseRow["status"][];
  providerId?: string;
  familyMemberId?: string;
  entitlementId?: string;
  /** inclusive ISO dates on service_date */
  from?: string;
  to?: string;
  /** only expenses that are not part of any claim yet */
  unclaimedOnly?: boolean;
  /** "service" (default): newest receipt date first. "created": most recently entered first. */
  sort?: "service" | "created";
};

export async function listExpenses(ctx: TenantContext, f: ExpenseFilter = {}) {
  const conds = [eq(E.householdId, ctx.householdId)];
  if (f.status) conds.push(Array.isArray(f.status) ? inArray(E.status, f.status) : eq(E.status, f.status));
  if (f.providerId) conds.push(eq(E.providerId, f.providerId));
  if (f.familyMemberId) conds.push(eq(E.familyMemberId, f.familyMemberId));
  if (f.entitlementId) conds.push(eq(E.entitlementId, f.entitlementId));
  if (f.from) conds.push(gte(E.serviceDate, f.from));
  if (f.to) conds.push(lte(E.serviceDate, f.to));
  if (f.unclaimedOnly) {
    conds.push(
      notExists(
        db
          .select({ x: sql`1` })
          .from(schema.claimExpenses)
          .where(and(eq(schema.claimExpenses.expenseId, E.id), eq(schema.claimExpenses.householdId, ctx.householdId))),
      ),
    );
  }
  const { limit, offset } = pageOf(f);
  const order = f.sort === "created" ? [desc(E.createdAt), desc(E.serial)] : [desc(E.serviceDate), desc(E.createdAt)];
  return db.select().from(E).where(and(...conds)).orderBy(...order).limit(limit).offset(offset);
}

export type ExpenseClaimInfo = { claimId: string; status: (typeof schema.claims.$inferSelect)["status"]; receiptCount: number; receivedAgorot: number };

/** For each receipt that is in a claim: the claim, its status, how many receipts it has and how much it received. */
export async function getExpenseClaimInfo(ctx: TenantContext, expenseIds: string[]): Promise<Map<string, ExpenseClaimInfo>> {
  const out = new Map<string, ExpenseClaimInfo>();
  if (expenseIds.length === 0) return out;
  const CE = schema.claimExpenses;
  const C = schema.claims;
  const links = await db
    .select({ expenseId: CE.expenseId, claimId: C.id, status: C.status })
    .from(CE)
    .innerJoin(C, eq(C.id, CE.claimId))
    .where(and(eq(CE.householdId, ctx.householdId), inArray(CE.expenseId, expenseIds)));
  const claimIds = [...new Set(links.map((l) => l.claimId))];
  if (claimIds.length === 0) return out;
  const [counts, received] = await Promise.all([
    db
      .select({ claimId: CE.claimId, n: sql<number>`count(*)`.mapWith(Number) })
      .from(CE)
      .where(and(eq(CE.householdId, ctx.householdId), inArray(CE.claimId, claimIds)))
      .groupBy(CE.claimId),
    db
      .select({ claimId: schema.paymentAllocations.claimId, total: sql<number>`coalesce(sum(${schema.paymentAllocations.amountAgorot}),0)`.mapWith(Number) })
      .from(schema.paymentAllocations)
      .where(and(eq(schema.paymentAllocations.householdId, ctx.householdId), inArray(schema.paymentAllocations.claimId, claimIds)))
      .groupBy(schema.paymentAllocations.claimId),
  ]);
  const countBy = new Map(counts.map((c) => [c.claimId, c.n]));
  const recBy = new Map(received.map((r) => [r.claimId, r.total]));
  for (const l of links) out.set(l.expenseId, { claimId: l.claimId, status: l.status, receiptCount: countBy.get(l.claimId) ?? 1, receivedAgorot: recBy.get(l.claimId) ?? 0 });
  return out;
}

export async function getExpense(ctx: TenantContext, id: string) {
  const rows = await db.select().from(E).where(and(eq(E.id, id), eq(E.householdId, ctx.householdId))).limit(1);
  return rows[0] ?? null;
}

/** Same provider + beneficiary + date + amount + receipt number already entered? */
export async function findDuplicateExpense(ctx: TenantContext, e: Pick<ExpenseInput, "providerId" | "familyMemberId" | "serviceDate" | "amountPaidAgorot" | "receiptNumber">) {
  const rows = await db
    .select()
    .from(E)
    .where(and(eq(E.householdId, ctx.householdId), eq(E.dedupeHash, expenseDedupeHash(e))))
    .limit(1);
  return rows[0] ?? null;
}

async function assertRefs(ex: Executor, ctx: TenantContext, input: Partial<ExpenseInput>) {
  await assertOwned(ex, ctx, schema.providers, input.providerId, "הספק");
  await assertOwned(ex, ctx, schema.familyMembers, input.familyMemberId, "בן המשפחה");
}

/**
 * Creates an expense. Rejects exact duplicates (conflict, details.existingId) unless `allowDuplicate`.
 * Expected refund is computed by services/expenses.ts (engine) after creation.
 */
export async function createExpense(ctx: TenantContext, input: ExpenseInput, opts: { allowDuplicate?: boolean } = {}): Promise<ExpenseRow> {
  assertWrite(ctx);
  return db.transaction(async (tx) => {
    await assertRefs(tx, ctx, input);
    const hash = expenseDedupeHash(input);
    if (!opts.allowDuplicate) {
      const dup = await tx.select({ id: E.id }).from(E).where(and(eq(E.householdId, ctx.householdId), eq(E.dedupeHash, hash))).limit(1);
      if (dup[0]) throw new DomainError("conflict", "נראה שהקבלה הזו כבר הוזנה.", { existingId: dup[0].id, duplicate: true });
    }
    const [row] = await tx
      .insert(E)
      .values({ ...input, householdId: ctx.householdId, dedupeHash: opts.allowDuplicate ? null : hash })
      .returning();
    await audit(tx, ctx, "create", "expense", row.id, null, row);
    return row;
  });
}

export async function updateExpense(ctx: TenantContext, id: string, input: Partial<ExpenseInput>): Promise<ExpenseRow> {
  assertWrite(ctx);
  return db.transaction(async (tx) => {
    await assertRefs(tx, ctx, input);
    const before = first(await tx.select().from(E).where(and(eq(E.id, id), eq(E.householdId, ctx.householdId))).limit(1), "ההוצאה");
    const merged = { ...before, ...defined(input) };
    const [row] = await tx
      .update(E)
      .set({ ...defined(input), dedupeHash: before.dedupeHash === null ? null : expenseDedupeHash(merged), updatedAt: new Date() })
      .where(and(eq(E.id, id), eq(E.householdId, ctx.householdId)))
      .returning();
    await audit(tx, ctx, "update", "expense", id, before, row);
    await recomputeClaimTotalsForExpenses(tx, ctx.householdId, [id]);
    return row;
  });
}

export async function setExpenseStatus(ctx: TenantContext, id: string, status: ExpenseRow["status"]) {
  return updateExpense(ctx, id, { status });
}

export async function deleteExpense(ctx: TenantContext, id: string): Promise<void> {
  assertWrite(ctx);
  await db.transaction(async (tx) => {
    const before = first(await tx.select().from(E).where(and(eq(E.id, id), eq(E.householdId, ctx.householdId))).limit(1), "ההוצאה");
    const link = await tx.select({ claimId: schema.claimExpenses.claimId }).from(schema.claimExpenses).where(eq(schema.claimExpenses.expenseId, id)).limit(1);
    if (link[0]) throw conflict("ההוצאה משויכת לבקשה. כדאי להוציא אותה מהבקשה לפני המחיקה.");
    await tx.delete(E).where(and(eq(E.id, id), eq(E.householdId, ctx.householdId)));
    await audit(tx, ctx, "delete", "expense", id, before, null);
  });
}

/** Writes the engine result. Not user-facing; called by services/expectations.ts. */
export async function saveExpectedRefund(
  ctx: TenantContext,
  id: string,
  r: { amountAgorot: number | null; status: ExpenseRow["expectedStatus"]; explanationHe: string; breakdown: Record<string, unknown> },
): Promise<void> {
  assertWrite(ctx);
  await db
    .update(E)
    .set({
      expectedRefundAgorot: r.amountAgorot,
      expectedStatus: r.status,
      expectedExplanationHe: r.explanationHe,
      expectedBreakdown: r.breakdown,
      updatedAt: new Date(),
    })
    .where(and(eq(E.id, id), eq(E.householdId, ctx.householdId)));
}

/** All refundable expenses of a household in calendar order (input for the expectation recompute). */
export async function listExpensesForRecompute(ctx: TenantContext, opts: { year?: number } = {}) {
  const conds = [eq(E.householdId, ctx.householdId)];
  if (opts.year) conds.push(gte(E.serviceDate, `${opts.year}-01-01`), lte(E.serviceDate, `${opts.year}-12-31`));
  return db.select().from(E).where(and(...conds)).orderBy(asc(E.serviceDate), asc(E.createdAt));
}

/** Months (YYYY-MM) in which each provider has expenses, for the "missing recurring receipt" rule. */
export async function listProviderExpenseMonths(ctx: TenantContext, sinceIso: string) {
  const rows = await db
    .select({ providerId: E.providerId, month: sql<string>`to_char(${E.serviceDate}, 'YYYY-MM')` })
    .from(E)
    .where(and(eq(E.householdId, ctx.householdId), gte(E.serviceDate, sinceIso)))
    .groupBy(E.providerId, sql`to_char(${E.serviceDate}, 'YYYY-MM')`);
  const m = new Map<string, string[]>();
  for (const r of rows) m.set(r.providerId, [...(m.get(r.providerId) ?? []), r.month]);
  return m;
}
