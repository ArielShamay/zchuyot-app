import { and, desc, eq } from "drizzle-orm";
import { assertEntityRef, assertWrite, audit, db, first, pageOf, schema, type Page, type TenantContext } from "./_shared";

const D = schema.documents;
export type DocumentRow = typeof D.$inferSelect;
export type DocumentInput = Omit<typeof D.$inferInsert, "id" | "householdId" | "createdAt" | "updatedAt" | "uploadedBy">;

export async function listDocuments(ctx: TenantContext, f: Page & { kind?: DocumentRow["kind"]; entityType?: string; entityId?: string } = {}) {
  const conds = [eq(D.householdId, ctx.householdId)];
  if (f.kind) conds.push(eq(D.kind, f.kind));
  if (f.entityType) conds.push(eq(D.entityType, f.entityType));
  if (f.entityId) conds.push(eq(D.entityId, f.entityId));
  const { limit, offset } = pageOf(f);
  return db.select().from(D).where(and(...conds)).orderBy(desc(D.createdAt)).limit(limit).offset(offset);
}

export async function getDocument(ctx: TenantContext, id: string) {
  const rows = await db.select().from(D).where(and(eq(D.id, id), eq(D.householdId, ctx.householdId))).limit(1);
  return rows[0] ?? null;
}

/** True when any documents row of the household still points at the stored file (indexed lookup, no row limit). */
export async function isStorageKeyInUse(ctx: TenantContext, storageKey: string): Promise<boolean> {
  const rows = await db.select({ id: D.id }).from(D).where(and(eq(D.householdId, ctx.householdId), eq(D.storageKey, storageKey))).limit(1);
  return rows.length > 0;
}

/** Stores metadata only. The (encrypted) bytes are written by the storage layer under `storageKey`. */
export async function createDocumentRecord(ctx: TenantContext, input: DocumentInput) {
  assertWrite(ctx);
  await assertEntityRef(db, ctx, input.entityType, input.entityId);
  const [row] = await db.insert(D).values({ ...input, householdId: ctx.householdId, uploadedBy: ctx.userId }).returning();
  return row;
}

export async function linkDocument(ctx: TenantContext, id: string, entityType: string | null, entityId: string | null) {
  assertWrite(ctx);
  await assertEntityRef(db, ctx, entityType, entityId);
  const [row] = await db
    .update(D)
    .set({ entityType, entityId, updatedAt: new Date() })
    .where(and(eq(D.id, id), eq(D.householdId, ctx.householdId)))
    .returning();
  return first(row ? [row] : [], "המסמך");
}

/** Removes the metadata row and returns it so the caller can delete the stored file (storageKey). */
export async function deleteDocumentRecord(ctx: TenantContext, id: string): Promise<DocumentRow> {
  assertWrite(ctx);
  const [row] = await db.delete(D).where(and(eq(D.id, id), eq(D.householdId, ctx.householdId))).returning();
  const doc = first(row ? [row] : [], "המסמך");
  await audit(db, ctx, "delete", "document", id, { kind: doc.kind, originalName: doc.originalName }, null);
  return doc;
}
