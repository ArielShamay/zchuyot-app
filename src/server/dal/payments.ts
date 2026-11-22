import { and, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { assertWrite, audit, db, first, pageOf, schema, type Page, type Tx, type TenantContext } from "./_shared";
import { applyDerivedClaimStatus } from "./claims";
import { conflict, invalid, notFound } from "./errors";

const P = schema.payments;
const PA = schema.paymentAllocations;

export type PaymentRow = typeof P.$inferSelect;
export type PaymentInput = Omit<typeof P.$inferInsert, "id" | "householdId" | "createdAt" | "updatedAt">;
export type AllocationInput = { claimId?: string | null; entitlementId?: string | null; amountAgorot: number };
export type PaymentWithTotals = PaymentRow & { allocatedAgorot: number; unallocatedAgorot: number };

const firstOfMonth = (d: string | null | undefined) => (d ? `${d.slice(0, 7)}-01` : null);

async function allocatedByPayment(ex: Tx | typeof db, householdId: string, ids: string[]) {
  const m = new Map<string, number>();
  if (ids.length === 0) return m;
  const rows = await ex
    .select({ paymentId: PA.paymentId, total: sql<number>`coalesce(sum(${PA.amountAgorot}),0)`.mapWith(Number) })
    .from(PA)
    .where(and(eq(PA.householdId, householdId), inArray(PA.paymentId, ids)))
    .groupBy(PA.paymentId);
  for (const r of rows) m.set(r.paymentId, r.total);
  return m;
}

export async function listPayments(ctx: TenantContext, f: Page & { year?: number; payslipMonth?: string; unallocatedOnly?: boolean } = {}): Promise<PaymentWithTotals[]> {
  const conds = [eq(P.householdId, ctx.householdId)];
  if (f.year) conds.push(gte(P.receivedOn, `${f.year}-01-01`), lte(P.receivedOn, `${f.year}-12-31`));
  if (f.payslipMonth) conds.push(eq(P.payslipMonth, firstOfMonth(f.payslipMonth) as string));
  const { limit, offset } = pageOf(f);
  const rows = await db.select().from(P).where(and(...conds)).orderBy(desc(P.receivedOn), desc(P.createdAt)).limit(limit).offset(offset);
  const alloc = await allocatedByPayment(db, ctx.householdId, rows.map((r) => r.id));
  const out = rows.map((r) => ({ ...r, allocatedAgorot: alloc.get(r.id) ?? 0, unallocatedAgorot: r.amountAgorot - (alloc.get(r.id) ?? 0) }));
  return f.unallocatedOnly ? out.filter((p) => p.unallocatedAgorot > 0) : out;
}

/** Money that came in and is not (fully) assigned to a claim or grant yet. */
export async function listUnallocatedPayments(ctx: TenantContext) {
  return listPayments(ctx, { unallocatedOnly: true, limit: 1000 });
}

export async function getPayment(ctx: TenantContext, id: string) {
  const rows = await db.select().from(P).where(and(eq(P.id, id), eq(P.householdId, ctx.householdId))).limit(1);
  if (rows.length === 0) return null;
  const allocations = await db.select().from(PA).where(and(eq(PA.paymentId, id), eq(PA.householdId, ctx.householdId)));
  const allocated = allocations.reduce((s, a) => s + a.amountAgorot, 0);
  return { payment: rows[0], allocations, allocatedAgorot: allocated, unallocatedAgorot: rows[0].amountAgorot - allocated };
}

/** Transaction-bound variant of createPayment (for services that compose several writes atomically). */
export async function createPaymentTx(tx: Tx, ctx: TenantContext, input: PaymentInput) {
  assertWrite(ctx);
  if (!(input.amountAgorot > 0)) throw invalid("סכום התשלום צריך להיות גדול מאפס.");
  if (input.payslipLineId) {
    const line = await tx.select({ id: schema.payslipLines.id }).from(schema.payslipLines).where(and(eq(schema.payslipLines.id, input.payslipLineId), eq(schema.payslipLines.householdId, ctx.householdId))).limit(1);
    if (line.length === 0) throw notFound("שורת התלוש");
  }
  const [row] = await tx.insert(P).values({ ...input, payslipMonth: firstOfMonth(input.payslipMonth), householdId: ctx.householdId }).returning();
  await audit(tx, ctx, "create", "payment", row.id, null, row);
  return row;
}

export async function createPayment(ctx: TenantContext, input: PaymentInput) {
  assertWrite(ctx);
  return db.transaction((tx) => createPaymentTx(tx, ctx, input));
}

export async function updatePayment(ctx: TenantContext, id: string, input: Partial<PaymentInput>, now: Date = new Date()) {
  assertWrite(ctx);
  return db.transaction(async (tx) => {
    // Row lock: serialises with concurrent allocatePayment / updatePayment so allocated can never exceed amount.
    const before = first(await tx.select().from(P).where(and(eq(P.id, id), eq(P.householdId, ctx.householdId))).limit(1).for("update"), "התשלום");
    if (input.amountAgorot !== undefined) {
      if (!(input.amountAgorot > 0)) throw invalid("סכום התשלום צריך להיות גדול מאפס.");
      const allocated = (await allocatedByPayment(tx, ctx.householdId, [id])).get(id) ?? 0;
      if (input.amountAgorot < allocated) throw conflict("הסכום קטן ממה ששויך כבר מהתשלום. כדאי לעדכן קודם את השיוך.");
    }
    const patch: Partial<typeof P.$inferInsert> = { updatedAt: now };
    for (const k of ["receivedOn", "amountAgorot", "source", "description"] as const) if (input[k] !== undefined) (patch as Record<string, unknown>)[k] = input[k];
    if (input.payslipMonth !== undefined) patch.payslipMonth = firstOfMonth(input.payslipMonth);
    const [row] = await tx.update(P).set(patch).where(and(eq(P.id, id), eq(P.householdId, ctx.householdId))).returning();
    await audit(tx, ctx, "update", "payment", id, before, row);
    return row;
  });
}

export async function deletePayment(ctx: TenantContext, id: string, now: Date = new Date()): Promise<void> {
  assertWrite(ctx);
  await db.transaction(async (tx) => {
    const before = first(await tx.select().from(P).where(and(eq(P.id, id), eq(P.householdId, ctx.householdId))).limit(1), "התשלום");
    const allocs = await tx.select().from(PA).where(and(eq(PA.paymentId, id), eq(PA.householdId, ctx.householdId)));
    await tx.delete(P).where(and(eq(P.id, id), eq(P.householdId, ctx.householdId)));
    for (const a of allocs) await audit(tx, ctx, "delete", "payment_allocation", a.id, a, null);
    await audit(tx, ctx, "delete", "payment", id, before, null);
    for (const claimId of new Set(allocs.map((a) => a.claimId).filter((x): x is string => !!x))) await applyDerivedClaimStatus(tx, ctx, claimId, now);
  });
}

/**
 * Replaces the allocations of a payment with `allocations` (sum must be <= the payment amount) and
 * re-derives paid / partially_paid for every affected claim. Each target must belong to the household.
 */
export async function allocatePayment(ctx: TenantContext, paymentId: string, allocations: AllocationInput[], now: Date = new Date()) {
  assertWrite(ctx);
  return db.transaction((tx) => allocatePaymentTx(tx, ctx, paymentId, allocations, now));
}

/**
 * Claim statuses that may receive money. draft / ready were never submitted, rejected needs an appeal first and
 * closed is final; allocating there would give a nonsensical status history.
 */
export const PAYABLE_CLAIM_STATUSES = ["submitted", "in_review", "needs_completion", "approved", "partially_paid", "paid", "appealed"] as const;

/** Transaction-bound allocatePayment. Locks the payment row (FOR UPDATE) before validating totals. */
export async function allocatePaymentTx(tx: Tx, ctx: TenantContext, paymentId: string, allocations: AllocationInput[], now: Date = new Date()) {
  assertWrite(ctx);
  {
    const payment = first(await tx.select().from(P).where(and(eq(P.id, paymentId), eq(P.householdId, ctx.householdId))).limit(1).for("update"), "התשלום");
    const total = allocations.reduce((s, a) => s + a.amountAgorot, 0);
    for (const a of allocations) {
      if (!Number.isInteger(a.amountAgorot) || a.amountAgorot <= 0) throw invalid("כל שיוך צריך להיות בסכום חיובי.");
      if (!a.claimId && !a.entitlementId) throw invalid("כל שיוך צריך להצביע על בקשה או על מענק.");
    }
    if (total > payment.amountAgorot) throw invalid("סכום השיוכים גדול מסכום התשלום שהתקבל.", { total, amount: payment.amountAgorot });
    let claimStatus = new Map<string, string>();
    const claimIds = [...new Set(allocations.map((a) => a.claimId).filter((x): x is string => !!x))];
    if (claimIds.length > 0) {
      const found = await tx.select({ id: schema.claims.id, status: schema.claims.status }).from(schema.claims).where(and(eq(schema.claims.householdId, ctx.householdId), inArray(schema.claims.id, claimIds)));
      if (found.length !== claimIds.length) throw notFound("הבקשה");
      claimStatus = new Map(found.map((c) => [c.id, c.status]));
    }
    const entIds = [...new Set(allocations.map((a) => a.entitlementId).filter((x): x is string => !!x))];
    if (entIds.length > 0) {
      const found = await tx.select({ id: schema.entitlements.id }).from(schema.entitlements).where(inArray(schema.entitlements.id, entIds));
      if (found.length !== entIds.length) throw notFound("הזכות");
    }
    const old = await tx.select().from(PA).where(and(eq(PA.paymentId, paymentId), eq(PA.householdId, ctx.householdId)));
    // Only claims that are newly targeted must be payable (an existing allocation may be kept as is).
    const payable: readonly string[] = PAYABLE_CLAIM_STATUSES;
    const oldClaims = new Set(old.map((a) => a.claimId));
    for (const [id, status] of claimStatus) {
      if (!oldClaims.has(id) && !payable.includes(status)) throw invalid("אפשר לשייך תשלום רק לבקשה שהוגשה. בקשות בטיוטה, דחויות או סגורות לא מקבלות שיוך.");
    }
    if (old.length > 0) await tx.delete(PA).where(and(eq(PA.paymentId, paymentId), eq(PA.householdId, ctx.householdId)));
    for (const a of old) await audit(tx, ctx, "delete", "payment_allocation", a.id, a, null);
    const created = allocations.length
      ? await tx
          .insert(PA)
          .values(allocations.map((a) => ({ householdId: ctx.householdId, paymentId, claimId: a.claimId ?? null, entitlementId: a.entitlementId ?? null, amountAgorot: a.amountAgorot })))
          .returning()
      : [];
    for (const a of created) await audit(tx, ctx, "create", "payment_allocation", a.id, null, a);
    const affected = new Set<string>([...old.map((a) => a.claimId), ...created.map((a) => a.claimId)].filter((x): x is string => !!x));
    for (const claimId of affected) await applyDerivedClaimStatus(tx, ctx, claimId, now);
    return { payment, allocations: created };
  }
}

export async function removeAllocation(ctx: TenantContext, allocationId: string, now: Date = new Date()): Promise<void> {
  assertWrite(ctx);
  await db.transaction(async (tx) => {
    const before = first(await tx.select().from(PA).where(and(eq(PA.id, allocationId), eq(PA.householdId, ctx.householdId))).limit(1), "השיוך");
    await tx.delete(PA).where(and(eq(PA.id, allocationId), eq(PA.householdId, ctx.householdId)));
    await audit(tx, ctx, "delete", "payment_allocation", allocationId, before, null);
    if (before.claimId) await applyDerivedClaimStatus(tx, ctx, before.claimId, now);
  });
}
