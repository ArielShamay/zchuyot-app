import { and, asc, desc, eq, sql } from "drizzle-orm";
import { assertOwned, assertWrite, audit, db, first, schema, type Tx, type TenantContext } from "./_shared";
import { conflict } from "./errors";

const S = schema.payslips;
const L = schema.payslipLines;

export type PayslipRow = typeof S.$inferSelect;
export type PayslipLineRow = typeof L.$inferSelect;
export type PayslipLineInput = { code?: string | null; label: string; currentAgorot: number; diffAgorot?: number };
export type PayslipInput = { month: string; documentId?: string | null; parsed?: boolean; totalAgorot?: number | null; lines?: PayslipLineInput[] };

const firstOfMonth = (d: string) => `${d.slice(0, 7)}-01`;

export async function listPayslips(ctx: TenantContext, f: { year?: number } = {}) {
  const conds = [eq(S.householdId, ctx.householdId)];
  if (f.year) conds.push(sql`${S.month} >= ${`${f.year}-01-01`}`, sql`${S.month} <= ${`${f.year}-12-31`}`);
  return db.select().from(S).where(and(...conds)).orderBy(desc(S.month));
}

export async function getPayslip(ctx: TenantContext, id: string) {
  const rows = await db.select().from(S).where(and(eq(S.id, id), eq(S.householdId, ctx.householdId))).limit(1);
  if (rows.length === 0) return null;
  const lines = await db.select().from(L).where(and(eq(L.payslipId, id), eq(L.householdId, ctx.householdId))).orderBy(asc(L.createdAt));
  return { payslip: rows[0], lines };
}

export async function getPayslipByMonth(ctx: TenantContext, month: string) {
  const rows = await db.select().from(S).where(and(eq(S.householdId, ctx.householdId), eq(S.month, firstOfMonth(month)))).limit(1);
  return rows[0] ?? null;
}

/**
 * One payslip per month: saving again for the same month replaces its lines (matched flags are reset).
 * Refused (conflict) when any payment is already linked to a line of that month: replacing the lines would
 * orphan the link and a later re-match would count the same income twice.
 */
export async function savePayslip(ctx: TenantContext, input: PayslipInput) {
  assertWrite(ctx);
  return db.transaction(async (tx) => {
    await assertOwned(tx, ctx, schema.documents, input.documentId, "המסמך");
    const month = firstOfMonth(input.month);
    if (input.lines) {
      const existing = (await tx.select({ id: S.id }).from(S).where(and(eq(S.householdId, ctx.householdId), eq(S.month, month))).limit(1))[0];
      if (existing) {
        const linked = await tx
          .select({ id: schema.payments.id })
          .from(schema.payments)
          .innerJoin(L, eq(L.id, schema.payments.payslipLineId))
          .where(and(eq(schema.payments.householdId, ctx.householdId), eq(L.payslipId, existing.id)))
          .limit(1);
        if (linked.length > 0) throw conflict("כבר נרשמו תשלומים משורות של התלוש הזה, ולכן אי אפשר להחליף את השורות. אפשר למחוק קודם את התשלומים שנוצרו ממנו.");
      }
    }
    const [payslip] = await tx
      .insert(S)
      .values({ householdId: ctx.householdId, month, documentId: input.documentId ?? null, parsed: input.parsed ?? false, totalAgorot: input.totalAgorot ?? null })
      .onConflictDoUpdate({
        target: [S.householdId, S.month],
        set: { documentId: input.documentId ?? null, parsed: input.parsed ?? false, totalAgorot: input.totalAgorot ?? null, updatedAt: new Date() },
      })
      .returning();
    let lines: PayslipLineRow[] = [];
    if (input.lines) {
      await tx.delete(L).where(and(eq(L.payslipId, payslip.id), eq(L.householdId, ctx.householdId)));
      if (input.lines.length > 0) {
        lines = await tx
          .insert(L)
          .values(input.lines.map((l) => ({ householdId: ctx.householdId, payslipId: payslip.id, code: l.code ?? null, label: l.label, currentAgorot: l.currentAgorot, diffAgorot: l.diffAgorot ?? 0 })))
          .returning();
      }
    }
    await audit(tx, ctx, "save", "payslip", payslip.id, null, { month, lines: input.lines?.length ?? null });
    return { payslip, lines };
  });
}

export async function setPayslipLineMatched(ctx: TenantContext, lineId: string, matched: boolean) {
  assertWrite(ctx);
  const [row] = await db.update(L).set({ matched }).where(and(eq(L.id, lineId), eq(L.householdId, ctx.householdId))).returning();
  return first(row ? [row] : [], "שורת התלוש");
}

/**
 * Atomically claims an unmatched line (matched=false -> true). Returns the line, or null when it does not exist,
 * belongs to another household, or was already matched (the caller aborts its transaction).
 */
export async function claimPayslipLineTx(tx: Tx, ctx: TenantContext, lineId: string) {
  assertWrite(ctx);
  const [row] = await tx.update(L).set({ matched: true }).where(and(eq(L.id, lineId), eq(L.householdId, ctx.householdId), eq(L.matched, false))).returning();
  return row ?? null;
}

export async function getPayslipLine(ctx: TenantContext, lineId: string) {
  const rows = await db.select().from(L).where(and(eq(L.id, lineId), eq(L.householdId, ctx.householdId))).limit(1);
  return rows[0] ?? null;
}

export async function deletePayslip(ctx: TenantContext, id: string): Promise<void> {
  assertWrite(ctx);
  await db.transaction(async (tx) => {
    const del = await tx.delete(S).where(and(eq(S.id, id), eq(S.householdId, ctx.householdId))).returning({ id: S.id });
    first(del, "התלוש");
    await audit(tx, ctx, "delete", "payslip", id, null, null);
  });
}
