import { and, desc, eq } from "drizzle-orm";
import { assertOwned, assertWrite, db, defined, first, pageOf, schema, type Executor, type Page, type TenantContext } from "./_shared";
import { resolveSystemTasks, upsertSystemTask } from "./tasks";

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

/** The one follow-up task of an inquiry ("נזכיר לך ביום הזה"). */
export const inquiryFollowUpKey = (inquiryId: string) => `inquiry:${inquiryId}:followup`;

/** Keeps the follow-up task in line with the inquiry: a date opens / moves the task, no date closes it. */
async function syncFollowUpTask(ex: Executor, ctx: TenantContext, row: InquiryRow): Promise<void> {
  const key = inquiryFollowUpKey(row.id);
  if (!row.followUpOn) {
    await resolveSystemTasks(ctx, key, ex);
    return;
  }
  await upsertSystemTask(
    ctx,
    {
      systemKey: key,
      title: `לחזור ולבדוק: ${row.topic}`.slice(0, 200),
      description: [row.contactName ? `דיברתי עם: ${row.contactName}` : null, row.summary ? `מה סוכם: ${row.summary}` : null].filter(Boolean).join("\n").slice(0, 600) || null,
      dueOn: row.followUpOn,
      priority: "normal",
      relatedType: "inquiry",
      relatedId: row.id,
    },
    { reopenIfDone: true, refresh: true },
    ex,
  );
}

export async function createInquiry(ctx: TenantContext, input: InquiryInput) {
  assertWrite(ctx);
  return db.transaction(async (tx) => {
    await assertOwned(tx, ctx, schema.claims, input.claimId, "הבקשה");
    const [row] = await tx.insert(I).values({ ...input, householdId: ctx.householdId }).returning();
    await syncFollowUpTask(tx, ctx, row);
    return row;
  });
}

export async function updateInquiry(ctx: TenantContext, id: string, input: Partial<InquiryInput>) {
  assertWrite(ctx);
  return db.transaction(async (tx) => {
    await assertOwned(tx, ctx, schema.claims, input.claimId, "הבקשה");
    const [row] = await tx.update(I).set({ ...defined(input), updatedAt: new Date() }).where(and(eq(I.id, id), eq(I.householdId, ctx.householdId))).returning();
    const found = first(row ? [row] : [], "הבירור");
    await syncFollowUpTask(tx, ctx, found);
    return found;
  });
}

export async function deleteInquiry(ctx: TenantContext, id: string): Promise<void> {
  assertWrite(ctx);
  await db.transaction(async (tx) => {
    const del = await tx.delete(I).where(and(eq(I.id, id), eq(I.householdId, ctx.householdId))).returning({ id: I.id });
    first(del, "הבירור");
    await tx.delete(schema.tasks).where(and(eq(schema.tasks.householdId, ctx.householdId), eq(schema.tasks.systemKey, inquiryFollowUpKey(id))));
  });
}
