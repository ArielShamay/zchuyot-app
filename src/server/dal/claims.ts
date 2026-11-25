import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import {
  canTransition,
  deriveStatusFromAllocations,
  transitionEffects,
  todayIso,
  type ClaimStatus,
} from "@/lib/engines";
import { assertOwned, assertWrite, audit, db, defined, first, pageOf, schema, type Executor, type Page, type Tx, type TenantContext } from "./_shared";
import { recomputeClaimTotals } from "./claim-totals";
import { conflict, invalid, notFound } from "./errors";
import { resolveSystemTasks, upsertSystemTask } from "./tasks";

const C = schema.claims;
const CE = schema.claimExpenses;
const E = schema.expenses;
const EV = schema.claimStatusEvents;
const PA = schema.paymentAllocations;

export type ClaimRow = typeof C.$inferSelect;
export type ClaimInput = Partial<
  Pick<ClaimRow, "providerId" | "entitlementId" | "periodLabel" | "channel" | "modReferenceNumber" | "notes" | "gapReason" | "gapNote">
>;
export type ClaimWithTotals = ClaimRow & { providerName: string | null; receivedAgorot: number; expenseCount: number };

/** Allocated money per claim (sum of payment allocations). */
export async function allocatedByClaim(ex: Executor, householdId: string, claimIds: string[]): Promise<Map<string, number>> {
  const m = new Map<string, number>();
  if (claimIds.length === 0) return m;
  const rows = await ex
    .select({ claimId: PA.claimId, total: sql<number>`coalesce(sum(${PA.amountAgorot}),0)`.mapWith(Number) })
    .from(PA)
    .where(and(eq(PA.householdId, householdId), inArray(PA.claimId, claimIds)))
    .groupBy(PA.claimId);
  for (const r of rows) if (r.claimId) m.set(r.claimId, r.total);
  return m;
}

async function expenseCounts(ex: Executor, householdId: string, claimIds: string[]): Promise<Map<string, number>> {
  const m = new Map<string, number>();
  if (claimIds.length === 0) return m;
  const rows = await ex
    .select({ claimId: CE.claimId, n: sql<number>`count(*)`.mapWith(Number) })
    .from(CE)
    .where(and(eq(CE.householdId, householdId), inArray(CE.claimId, claimIds)))
    .groupBy(CE.claimId);
  for (const r of rows) m.set(r.claimId, r.n);
  return m;
}

export async function listClaims(ctx: TenantContext, f: Page & { status?: ClaimStatus | ClaimStatus[]; providerId?: string } = {}): Promise<ClaimWithTotals[]> {
  const conds = [eq(C.householdId, ctx.householdId)];
  if (f.status) conds.push(Array.isArray(f.status) ? inArray(C.status, f.status) : eq(C.status, f.status));
  if (f.providerId) conds.push(eq(C.providerId, f.providerId));
  const { limit, offset } = pageOf(f);
  const rows = await db
    .select({ claim: C, providerName: schema.providers.name })
    .from(C)
    .leftJoin(schema.providers, eq(schema.providers.id, C.providerId))
    .where(and(...conds))
    .orderBy(desc(C.statusChangedAt), desc(C.createdAt))
    .limit(limit)
    .offset(offset);
  const ids = rows.map((r) => r.claim.id);
  const [alloc, counts] = await Promise.all([allocatedByClaim(db, ctx.householdId, ids), expenseCounts(db, ctx.householdId, ids)]);
  return rows.map((r) => ({ ...r.claim, providerName: r.providerName, receivedAgorot: alloc.get(r.claim.id) ?? 0, expenseCount: counts.get(r.claim.id) ?? 0 }));
}

export async function getClaim(ctx: TenantContext, id: string) {
  const rows = await db
    .select({ claim: C, providerName: schema.providers.name })
    .from(C)
    .leftJoin(schema.providers, eq(schema.providers.id, C.providerId))
    .where(and(eq(C.id, id), eq(C.householdId, ctx.householdId)))
    .limit(1);
  if (rows.length === 0) return null;
  const claim = rows[0].claim;
  const [expenses, events, allocations, alloc] = await Promise.all([
    db
      .select({ expense: E })
      .from(CE)
      .innerJoin(E, eq(E.id, CE.expenseId))
      .where(and(eq(CE.claimId, id), eq(CE.householdId, ctx.householdId)))
      .orderBy(asc(E.serviceDate)),
    db.select().from(EV).where(and(eq(EV.claimId, id), eq(EV.householdId, ctx.householdId))).orderBy(asc(EV.at)),
    getClaimAllocations(ctx, id),
    allocatedByClaim(db, ctx.householdId, [id]),
  ]);
  return {
    claim,
    providerName: rows[0].providerName,
    expenses: expenses.map((e) => e.expense),
    events,
    allocations,
    receivedAgorot: alloc.get(id) ?? 0,
  };
}

export async function getClaimAllocations(ctx: TenantContext, claimId: string) {
  return db
    .select({
      allocationId: PA.id,
      paymentId: PA.paymentId,
      amountAgorot: PA.amountAgorot,
      receivedOn: schema.payments.receivedOn,
      payslipMonth: schema.payments.payslipMonth,
      source: schema.payments.source,
    })
    .from(PA)
    .innerJoin(schema.payments, eq(schema.payments.id, PA.paymentId))
    .where(and(eq(PA.claimId, claimId), eq(PA.householdId, ctx.householdId), eq(schema.payments.householdId, ctx.householdId)))
    .orderBy(asc(schema.payments.receivedOn));
}

export async function listClaimStatusEvents(ctx: TenantContext, claimId: string) {
  return db.select().from(EV).where(and(eq(EV.claimId, claimId), eq(EV.householdId, ctx.householdId))).orderBy(asc(EV.at));
}

async function insertEvent(tx: Executor, ctx: TenantContext, claimId: string, from: ClaimStatus | null, to: ClaimStatus, at: Date, note?: string | null) {
  await tx.insert(EV).values({ householdId: ctx.householdId, claimId, fromStatus: from, toStatus: to, at, actorUserId: ctx.userId, note: note ?? null });
}

export async function createClaim(ctx: TenantContext, input: ClaimInput = {}, now: Date = new Date()) {
  assertWrite(ctx);
  return db.transaction(async (tx) => {
    await assertOwned(tx, ctx, schema.providers, input.providerId, "הספק");
    const [row] = await tx
      .insert(C)
      .values({ ...defined(input), householdId: ctx.householdId, status: "draft", statusChangedAt: now })
      .returning();
    await insertEvent(tx, ctx, row.id, null, "draft", now, "נוצרה בקשה");
    await audit(tx, ctx, "create", "claim", row.id, null, row);
    return row;
  });
}

async function createClaimFromExpensesTx(
  tx: Tx,
  ctx: TenantContext,
  expenseIds: string[],
  opts: { periodLabel?: string; now: Date },
): Promise<ClaimRow> {
  if (expenseIds.length === 0) throw invalid("צריך לבחור לפחות הוצאה אחת.");
  const exps = await tx.select().from(E).where(and(eq(E.householdId, ctx.householdId), inArray(E.id, expenseIds)));
  if (exps.length !== new Set(expenseIds).size) throw notFound("אחת ההוצאות");
  const claimed = await tx.select({ id: CE.expenseId }).from(CE).where(and(eq(CE.householdId, ctx.householdId), inArray(CE.expenseId, expenseIds)));
  if (claimed.length > 0) throw conflict("אחת ההוצאות כבר נמצאת בבקשה אחרת.");
  if (exps.some((e) => e.status !== "pending_submission")) throw conflict("אפשר לצרף לבקשה רק הוצאות שממתינות להגשה.");
  const providerIds = new Set(exps.map((e) => e.providerId));
  const entitlementIds = new Set(exps.map((e) => e.entitlementId));
  const months = exps.map((e) => e.serviceDate.slice(0, 7)).sort();
  const [claim] = await tx
    .insert(C)
    .values({
      householdId: ctx.householdId,
      providerId: providerIds.size === 1 ? [...providerIds][0] : null,
      entitlementId: entitlementIds.size === 1 ? [...entitlementIds][0] : null,
      periodLabel: opts.periodLabel ?? months[0],
      status: "draft",
      statusChangedAt: opts.now,
    })
    .returning();
  await tx.insert(CE).values(exps.map((e) => ({ householdId: ctx.householdId, claimId: claim.id, expenseId: e.id })));
  await recomputeClaimTotals(tx, ctx.householdId, claim.id);
  await insertEvent(tx, ctx, claim.id, null, "draft", opts.now, "נוצרה מקבלות הספק");
  const [fresh] = await tx.select().from(C).where(eq(C.id, claim.id));
  await audit(tx, ctx, "create", "claim", claim.id, null, { ...fresh, expenseIds });
  return fresh;
}

/** Draft claim from a set of pending, unclaimed expenses (provider/entitlement inferred when uniform). */
export async function createClaimFromExpenses(ctx: TenantContext, expenseIds: string[], opts: { periodLabel?: string; now?: Date } = {}) {
  assertWrite(ctx);
  return db.transaction((tx) => createClaimFromExpensesTx(tx, ctx, expenseIds, { periodLabel: opts.periodLabel, now: opts.now ?? new Date() }));
}

export type MonthlyBasket = {
  providerId: string;
  providerName: string;
  entitlementId: string;
  /** YYYY-MM of the service date */
  month: string;
  expenseIds: string[];
  requestedAgorot: number;
  /** null when at least one expense has no known expected refund */
  expectedAgorot: number | null;
  unknownCount: number;
};

/** "Monthly basket": pending, unclaimed expenses grouped by provider + entitlement + service month. */
export async function previewMonthlyBaskets(ctx: TenantContext, opts: { month?: string } = {}): Promise<MonthlyBasket[]> {
  const rows = await db
    .select({ e: E, providerName: schema.providers.name })
    .from(E)
    .innerJoin(schema.providers, eq(schema.providers.id, E.providerId))
    .where(
      and(
        eq(E.householdId, ctx.householdId),
        eq(E.status, "pending_submission"),
        sql`not exists (select 1 from ${CE} where ${CE.expenseId} = ${E.id})`,
      ),
    )
    .orderBy(asc(E.serviceDate));
  const map = new Map<string, MonthlyBasket>();
  for (const { e, providerName } of rows) {
    const month = e.serviceDate.slice(0, 7);
    if (opts.month && month !== opts.month) continue;
    const key = `${e.providerId}|${e.entitlementId}|${month}`;
    const b = map.get(key) ?? { providerId: e.providerId, providerName, entitlementId: e.entitlementId, month, expenseIds: [], requestedAgorot: 0, expectedAgorot: 0, unknownCount: 0 };
    b.expenseIds.push(e.id);
    b.requestedAgorot += e.amountPaidAgorot;
    if (e.expectedRefundAgorot === null) b.unknownCount += 1;
    else b.expectedAgorot = (b.expectedAgorot ?? 0) + e.expectedRefundAgorot;
    map.set(key, b);
  }
  return [...map.values()].map((b) => ({ ...b, expectedAgorot: b.unknownCount > 0 ? null : b.expectedAgorot })).sort((a, b) => a.month.localeCompare(b.month) || a.providerName.localeCompare(b.providerName));
}

/** Creates one draft claim per basket. Idempotent: already-claimed expenses are never picked again. */
export async function createMonthlyBaskets(ctx: TenantContext, opts: { month?: string; now?: Date } = {}) {
  assertWrite(ctx);
  const baskets = await previewMonthlyBaskets(ctx, { month: opts.month });
  const created: ClaimRow[] = [];
  for (const b of baskets) {
    created.push(await db.transaction((tx) => createClaimFromExpensesTx(tx, ctx, b.expenseIds, { periodLabel: b.month, now: opts.now ?? new Date() })));
  }
  return created;
}

const EDITABLE: readonly ClaimStatus[] = ["draft", "ready", "needs_completion"];

export async function addExpensesToClaim(ctx: TenantContext, claimId: string, expenseIds: string[]) {
  assertWrite(ctx);
  await db.transaction(async (tx) => {
    const claim = first(await tx.select().from(C).where(and(eq(C.id, claimId), eq(C.householdId, ctx.householdId))).limit(1), "הבקשה");
    if (!EDITABLE.includes(claim.status)) throw conflict("אי אפשר לשנות את ההוצאות בבקשה במצב הזה.");
    const exps = await tx.select().from(E).where(and(eq(E.householdId, ctx.householdId), inArray(E.id, expenseIds)));
    if (exps.length !== new Set(expenseIds).size) throw notFound("אחת ההוצאות");
    const claimed = await tx.select({ id: CE.expenseId }).from(CE).where(and(eq(CE.householdId, ctx.householdId), inArray(CE.expenseId, expenseIds)));
    if (claimed.length > 0) throw conflict("אחת ההוצאות כבר נמצאת בבקשה.");
    if (exps.some((e) => e.status !== "pending_submission")) throw conflict("אפשר לצרף רק הוצאות שממתינות להגשה.");
    await tx.insert(CE).values(exps.map((e) => ({ householdId: ctx.householdId, claimId, expenseId: e.id })));
    if (claim.status === "needs_completion") await tx.update(E).set({ status: "in_claim" }).where(and(eq(E.householdId, ctx.householdId), inArray(E.id, expenseIds)));
    await recomputeClaimTotals(tx, ctx.householdId, claimId);
    await audit(tx, ctx, "add_expenses", "claim", claimId, null, { expenseIds });
  });
}

export async function removeExpenseFromClaim(ctx: TenantContext, claimId: string, expenseId: string) {
  assertWrite(ctx);
  await db.transaction(async (tx) => {
    const claim = first(await tx.select().from(C).where(and(eq(C.id, claimId), eq(C.householdId, ctx.householdId))).limit(1), "הבקשה");
    if (!EDITABLE.includes(claim.status)) throw conflict("אי אפשר לשנות את ההוצאות בבקשה במצב הזה.");
    const del = await tx.delete(CE).where(and(eq(CE.claimId, claimId), eq(CE.expenseId, expenseId), eq(CE.householdId, ctx.householdId))).returning({ id: CE.id });
    first(del, "ההוצאה בבקשה");
    await tx.update(E).set({ status: "pending_submission" }).where(and(eq(E.id, expenseId), eq(E.householdId, ctx.householdId)));
    await recomputeClaimTotals(tx, ctx.householdId, claimId);
    await audit(tx, ctx, "remove_expense", "claim", claimId, { expenseId }, null);
  });
}

export async function updateClaim(ctx: TenantContext, id: string, input: ClaimInput) {
  assertWrite(ctx);
  return db.transaction(async (tx) => {
    await assertOwned(tx, ctx, schema.providers, input.providerId, "הספק");
    const before = first(await tx.select().from(C).where(and(eq(C.id, id), eq(C.householdId, ctx.householdId))).limit(1), "הבקשה");
    const [row] = await tx
      .update(C)
      .set({ ...defined(input), updatedAt: new Date() })
      .where(and(eq(C.id, id), eq(C.householdId, ctx.householdId)))
      .returning();
    await audit(tx, ctx, "update", "claim", id, before, row);
    return row;
  });
}

/** Only draft / ready claims can be deleted; their expenses go back to the pending basket. */
export async function deleteClaim(ctx: TenantContext, id: string): Promise<void> {
  assertWrite(ctx);
  await db.transaction(async (tx) => {
    const before = first(await tx.select().from(C).where(and(eq(C.id, id), eq(C.householdId, ctx.householdId))).limit(1), "הבקשה");
    if (before.status !== "draft" && before.status !== "ready") throw conflict("אפשר למחוק רק בקשה שעדיין לא הוגשה.");
    await tx.delete(C).where(and(eq(C.id, id), eq(C.householdId, ctx.householdId)));
    await audit(tx, ctx, "delete", "claim", id, before, null);
  });
}

export type TransitionOptions = {
  note?: string | null;
  gapReason?: ClaimRow["gapReason"];
  gapNote?: string | null;
  channel?: ClaimRow["channel"];
  modReferenceNumber?: string | null;
  at?: Date;
};

/** Internal: runs inside a transaction. `system` bypasses the guards (used for payment-derived statuses). */
export async function applyClaimTransition(
  tx: Tx,
  ctx: TenantContext,
  claimId: string,
  to: ClaimStatus,
  opts: TransitionOptions = {},
  system = false,
): Promise<ClaimRow> {
  const at = opts.at ?? new Date();
  const before = first(await tx.select().from(C).where(and(eq(C.id, claimId), eq(C.householdId, ctx.householdId))).limit(1), "הבקשה");
  const [cnt, alloc] = await Promise.all([expenseCounts(tx, ctx.householdId, [claimId]), allocatedByClaim(tx, ctx.householdId, [claimId])]);
  if (!system) {
    const guard = canTransition(before.status, to, {
      expenseCount: cnt.get(claimId) ?? 0,
      allocatedAgorot: alloc.get(claimId) ?? 0,
      expectedAgorot: before.expectedAgorot,
      requestedAgorot: before.requestedAgorot,
      gapReason: opts.gapReason ?? before.gapReason,
      note: opts.note,
    });
    if (!guard.ok) throw invalid(guard.reasonHe);
  }
  const today = todayIso(at);
  const fx = transitionEffects(claimId, before.status, to, today);
  const patch: Partial<typeof C.$inferInsert> = {
    ...defined({ gapReason: opts.gapReason, gapNote: opts.gapNote, channel: opts.channel, modReferenceNumber: opts.modReferenceNumber }),
    status: to,
    statusChangedAt: at,
    updatedAt: new Date(),
  };
  if (fx.some((f) => f.type === "set_submitted_at")) patch.submittedAt = at;
  const [row] = await tx.update(C).set(patch).where(and(eq(C.id, claimId), eq(C.householdId, ctx.householdId))).returning();
  await insertEvent(tx, ctx, claimId, before.status, to, at, opts.note);
  for (const f of fx) {
    if (f.type === "mark_expenses") {
      const ids = (await tx.select({ id: CE.expenseId }).from(CE).where(and(eq(CE.claimId, claimId), eq(CE.householdId, ctx.householdId)))).map((r) => r.id);
      if (ids.length === 0) continue;
      const from = f.status === "in_claim" ? "pending_submission" : "in_claim";
      await tx.update(E).set({ status: f.status }).where(and(eq(E.householdId, ctx.householdId), inArray(E.id, ids), eq(E.status, from)));
    } else if (f.type === "create_task") {
      // needs_completion: the "what's missing" note enriches the single system task (no second, manual task).
      const missing = to === "needs_completion" && opts.note ? opts.note.trim() : "";
      await upsertSystemTask(
        ctx,
        { systemKey: f.systemKey, title: f.titleHe, description: missing ? `מה האגף ביקש: ${missing}`.slice(0, 600) : undefined, dueOn: f.dueOn, priority: f.priority, relatedType: "claim", relatedId: claimId },
        { reopenIfDone: true, refresh: true },
        tx,
      );
    } else if (f.type === "resolve_tasks") {
      await resolveSystemTasks(ctx, f.systemKeyPrefix, tx, at);
    }
  }
  // A rejected claim's expenses stop consuming annual caps / quotas (status "rejected"); an appeal (or resubmission) gives them back.
  if (to !== before.status && (to === "rejected" || before.status === "rejected")) {
    const ids = (await tx.select({ id: CE.expenseId }).from(CE).where(and(eq(CE.claimId, claimId), eq(CE.householdId, ctx.householdId)))).map((r) => r.id);
    if (ids.length > 0) {
      if (to === "rejected") await tx.update(E).set({ status: "rejected" }).where(and(eq(E.householdId, ctx.householdId), inArray(E.id, ids), eq(E.status, "in_claim")));
      else if (to === "appealed" || to === "submitted") await tx.update(E).set({ status: "in_claim" }).where(and(eq(E.householdId, ctx.householdId), inArray(E.id, ids), eq(E.status, "rejected")));
    }
  }
  await audit(tx, ctx, "status", "claim", claimId, { status: before.status, gapReason: before.gapReason }, { status: to, gapReason: row.gapReason, note: opts.note ?? null, system });
  return row;
}

/** Moves a claim through the state machine (guards + side effects: events, tasks, expense statuses). */
export async function transitionClaim(ctx: TenantContext, claimId: string, to: ClaimStatus, opts: TransitionOptions = {}) {
  assertWrite(ctx);
  return db.transaction((tx) => applyClaimTransition(tx, ctx, claimId, to, opts));
}

/** Internal: after allocations change, derive paid / partially_paid for one claim. */
export async function applyDerivedClaimStatus(tx: Tx, ctx: TenantContext, claimId: string, at: Date): Promise<ClaimRow | null> {
  const claim = (await tx.select().from(C).where(and(eq(C.id, claimId), eq(C.householdId, ctx.householdId))).limit(1))[0];
  if (!claim) return null;
  const alloc = (await allocatedByClaim(tx, ctx.householdId, [claimId])).get(claimId) ?? 0;
  const derived = deriveStatusFromAllocations({ currentStatus: claim.status, allocatedAgorot: alloc, expectedAgorot: claim.expectedAgorot, requestedAgorot: claim.requestedAgorot });
  if (!derived) return null;
  return applyClaimTransition(tx, ctx, claimId, derived.status, { note: derived.reasonHe, at }, true);
}

/* ------------------------------------------------------------------------------------------------
 * Manual status changes ("click the status and pick another one"), requested by the product owner.
 * Unlike transitionClaim these ignore the TRANSITIONS table: any status can be picked from any status.
 * Side effects (events, system tasks, receipt statuses) still run through applyClaimTransition.
 * --------------------------------------------------------------------------------------------- */

const P = schema.payments;
const PAID_LIKE: readonly ClaimStatus[] = ["paid", "partially_paid"];
/** Leaving a paid status for one of these keeps the money (closing a paid claim is not "the money never came"). */
const KEEPS_MONEY: readonly ClaimStatus[] = ["paid", "partially_paid", "closed"];

export type ManualStatusOptions = {
  note?: string | null;
  /** partially_paid: how much has been received in total (agorot). */
  receivedAgorot?: number | null;
  modReferenceNumber?: string | null;
  channel?: ClaimRow["channel"];
  at?: Date;
};

/** Deletes the payments that were created automatically by a manual "paid" mark on this claim. */
async function deleteAutoPayments(tx: Tx, ctx: TenantContext, claimId: string): Promise<void> {
  const rows = await tx
    .select({ paymentId: PA.paymentId })
    .from(PA)
    .innerJoin(P, eq(P.id, PA.paymentId))
    .where(and(eq(PA.claimId, claimId), eq(PA.householdId, ctx.householdId), eq(P.fromStatusChange, true)));
  const ids = [...new Set(rows.map((r) => r.paymentId))];
  if (ids.length === 0) return;
  await tx.delete(P).where(and(eq(P.householdId, ctx.householdId), inArray(P.id, ids)));
  await audit(tx, ctx, "delete", "payment", claimId, { autoPaymentIds: ids }, null);
}

async function addAutoPayment(tx: Tx, ctx: TenantContext, claimId: string, amountAgorot: number, at: Date): Promise<void> {
  if (!(amountAgorot > 0)) return;
  const [payment] = await tx
    .insert(P)
    .values({
      householdId: ctx.householdId,
      receivedOn: todayIso(at),
      amountAgorot,
      source: "payslip",
      description: "סומן ידנית: הכסף התקבל",
      fromStatusChange: true,
    })
    .returning();
  await tx.insert(PA).values({ householdId: ctx.householdId, paymentId: payment.id, claimId, amountAgorot });
  await audit(tx, ctx, "create", "payment", payment.id, null, { ...payment, claimId });
}

export async function setClaimStatusManualTx(tx: Tx, ctx: TenantContext, claimId: string, to: ClaimStatus, opts: ManualStatusOptions = {}): Promise<ClaimRow> {
  const at = opts.at ?? new Date();
  const before = first(await tx.select().from(C).where(and(eq(C.id, claimId), eq(C.householdId, ctx.householdId))).limit(1), "הבקשה");
  const count = (await expenseCounts(tx, ctx.householdId, [claimId])).get(claimId) ?? 0;
  if ((to === "ready" || to === "submitted") && count < 1) throw invalid("כדי להגיש צריך לצרף לבקשה לפחות קבלה אחת.");

  if (to === "partially_paid" || (PAID_LIKE.includes(before.status) && !KEEPS_MONEY.includes(to))) {
    await deleteAutoPayments(tx, ctx, claimId);
  }
  if (to === "paid") {
    const received = (await allocatedByClaim(tx, ctx.householdId, [claimId])).get(claimId) ?? 0;
    const target = before.expectedAgorot ?? before.requestedAgorot;
    await addAutoPayment(tx, ctx, claimId, target - received, at);
  } else if (to === "partially_paid" && opts.receivedAgorot != null) {
    const real = (await allocatedByClaim(tx, ctx.householdId, [claimId])).get(claimId) ?? 0;
    await addAutoPayment(tx, ctx, claimId, opts.receivedAgorot - real, at);
  }

  const details = { channel: opts.channel ?? undefined, modReferenceNumber: opts.modReferenceNumber || undefined };
  if (before.status === to) {
    // Same status (e.g. a new partial amount): no new event, only the money / details change.
    const [row] = await tx
      .update(C)
      .set({ ...defined(details), updatedAt: new Date() })
      .where(and(eq(C.id, claimId), eq(C.householdId, ctx.householdId)))
      .returning();
    return row;
  }
  // A claim that was never submitted gets a "submitted" step first, so it has a submission date.
  if ((before.status === "draft" || before.status === "ready") && !["draft", "ready", "submitted", "closed"].includes(to)) {
    await applyClaimTransition(tx, ctx, claimId, "submitted", { at, ...details }, true);
  }
  return applyClaimTransition(tx, ctx, claimId, to, { note: opts.note?.trim() || "עודכן ידנית", at, ...details }, true);
}

/** "Pick any status": see setClaimStatusManualTx. */
export async function setClaimStatusManual(ctx: TenantContext, claimId: string, to: ClaimStatus, opts: ManualStatusOptions = {}) {
  assertWrite(ctx);
  return db.transaction((tx) => setClaimStatusManualTx(tx, ctx, claimId, to, opts));
}

export type ReceiptStatusTarget = ClaimStatus | "pending_submission" | "not_for_submission";

/**
 * Manual status of ONE receipt (the combined status the user sees):
 * - receipt in a claim + claim status: changes that claim (all of its receipts);
 * - receipt in a claim + "pending" / "not for submission": takes the receipt out of the claim (an emptied claim is deleted);
 * - free receipt + claim status: a claim is created for this receipt and moved to that status;
 * - free receipt + "pending" / "not for submission": only the receipt status changes.
 * Returns the claim id when the receipt ends up in a claim.
 */
export async function setReceiptStatus(ctx: TenantContext, expenseId: string, to: ReceiptStatusTarget, opts: ManualStatusOptions = {}): Promise<{ claimId: string | null }> {
  assertWrite(ctx);
  const at = opts.at ?? new Date();
  return db.transaction(async (tx) => {
    const exp = first(await tx.select().from(E).where(and(eq(E.id, expenseId), eq(E.householdId, ctx.householdId))).limit(1), "הקבלה");
    const link = (await tx.select({ claimId: CE.claimId }).from(CE).where(and(eq(CE.expenseId, expenseId), eq(CE.householdId, ctx.householdId))).limit(1))[0];
    if (to === "pending_submission" || to === "not_for_submission") {
      if (link) {
        await tx.delete(CE).where(and(eq(CE.expenseId, expenseId), eq(CE.householdId, ctx.householdId)));
        const left = (await expenseCounts(tx, ctx.householdId, [link.claimId])).get(link.claimId) ?? 0;
        if (left === 0) {
          await deleteAutoPayments(tx, ctx, link.claimId);
          await tx.delete(C).where(and(eq(C.id, link.claimId), eq(C.householdId, ctx.householdId)));
          await audit(tx, ctx, "delete", "claim", link.claimId, { reason: "last receipt removed manually" }, null);
        } else {
          await recomputeClaimTotals(tx, ctx.householdId, link.claimId);
        }
      }
      await tx.update(E).set({ status: to, updatedAt: new Date() }).where(and(eq(E.id, expenseId), eq(E.householdId, ctx.householdId)));
      await audit(tx, ctx, "status", "expense", expenseId, { status: exp.status }, { status: to });
      return { claimId: null };
    }
    let claimId = link?.claimId;
    if (!claimId) {
      if (exp.status !== "pending_submission") {
        await tx.update(E).set({ status: "pending_submission" }).where(and(eq(E.id, expenseId), eq(E.householdId, ctx.householdId)));
      }
      const claim = await createClaimFromExpensesTx(tx, ctx, [expenseId], { now: at });
      claimId = claim.id;
    }
    await setClaimStatusManualTx(tx, ctx, claimId, to, { ...opts, at });
    return { claimId };
  });
}

/**
 * "Already submitted on the Ministry site": one claim for the given new receipts, moved straight to "submitted"
 * with the real time. Used by the add-receipt form.
 */
export async function submitReceiptsNow(
  ctx: TenantContext,
  expenseIds: string[],
  opts: { modReferenceNumber?: string | null; channel?: ClaimRow["channel"]; at?: Date } = {},
): Promise<ClaimRow> {
  assertWrite(ctx);
  const at = opts.at ?? new Date();
  return db.transaction(async (tx) => {
    const claim = await createClaimFromExpensesTx(tx, ctx, expenseIds, { now: at });
    return applyClaimTransition(
      tx,
      ctx,
      claim.id,
      "submitted",
      { at, channel: opts.channel ?? "personal_area", modReferenceNumber: opts.modReferenceNumber || undefined, note: "נרשמה כבקשה שכבר הוגשה" },
      true,
    );
  });
}
