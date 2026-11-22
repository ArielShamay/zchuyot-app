import { and, desc, eq } from "drizzle-orm";
import { assertOwner, db, pageOf, schema, type Page, type TenantContext } from "./_shared";

const A = schema.auditLog;

/** Change history. Owner only (it contains before/after snapshots). */
export async function listAuditLog(ctx: TenantContext, f: Page & { entityType?: string; entityId?: string } = {}) {
  assertOwner(ctx);
  const conds = [eq(A.householdId, ctx.householdId)];
  if (f.entityType) conds.push(eq(A.entityType, f.entityType));
  if (f.entityId) conds.push(eq(A.entityId, f.entityId));
  const { limit, offset } = pageOf(f, 100);
  return db.select().from(A).where(and(...conds)).orderBy(desc(A.at)).limit(limit).offset(offset);
}
