import { and, desc, eq } from "drizzle-orm";
import { assertOwned, assertWrite, db, defined, first, pageOf, schema, type Page, type TenantContext } from "./_shared";

const I = schema.inquiries;
export type InquiryRow = typeof I.$inferSelect;
export type InquiryInput = Omit<typeof I.$inferInsert, "id" | "householdId" | "createdAt" | "updatedAt">;

export async function listInquiries(ctx: TenantContext, f: Page & { claimId?: string } = {}) {
  const conds = [eq(I.householdId, ctx.householdId)];
  if (f.claimId) conds.push(eq(I.claimId, f.claimId));
  const { limit, offset } = pageOf(f);
  return db.select().from(I).where(and(...conds)).orderBy(desc(I.occurredAt)).limit(limit).offset(offset);
}

export async function getInquiry(ctx: TenantContext, id: string) {
  const rows = await db.select().from(I).where(and(eq(I.id, id), eq(I.householdId, ctx.householdId))).limit(1);
  return rows[0] ?? null;
}

export async function createInquiry(ctx: TenantContext, input: InquiryInput) {
  assertWrite(ctx);
  return db.transaction(async (tx) => {
    await assertOwned(tx, ctx, schema.claims, input.claimId, "הבקשה");
    const [row] = await tx.insert(I).values({ ...input, householdId: ctx.householdId }).returning();
    return row;
  });
}

export async function updateInquiry(ctx: TenantContext, id: string, input: Partial<InquiryInput>) {
  assertWrite(ctx);
  return db.transaction(async (tx) => {
    await assertOwned(tx, ctx, schema.claims, input.claimId, "הבקשה");
    const [row] = await tx.update(I).set({ ...defined(input), updatedAt: new Date() }).where(and(eq(I.id, id), eq(I.householdId, ctx.householdId))).returning();
    return first(row ? [row] : [], "הבירור");
  });
}

export async function deleteInquiry(ctx: TenantContext, id: string): Promise<void> {
  assertWrite(ctx);
  const del = await db.delete(I).where(and(eq(I.id, id), eq(I.householdId, ctx.householdId))).returning({ id: I.id });
  first(del, "הבירור");
}
