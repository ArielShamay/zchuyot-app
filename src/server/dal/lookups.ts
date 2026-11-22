import { and, asc, eq, inArray } from "drizzle-orm";
import { db, schema, type TenantContext } from "./_shared";
import type { ClaimRow } from "./claims";
import type { DocumentRow } from "./documents";
import type { ExpenseRow } from "./expenses";

/**
 * Targeted, indexed lookups that replace "list 1000 rows and filter in memory" workarounds.
 * Tenant functions always filter by householdId; `getEntitlementWithCitationsById` is the GLOBAL catalog.
 */

/** Expenses of the household with the given ids (ids of other households are silently absent). Oldest service date first. */
export async function listExpensesByIds(ctx: TenantContext, ids: string[]): Promise<ExpenseRow[]> {
  if (ids.length === 0) return [];
  const E = schema.expenses;
  return db
    .select()
    .from(E)
    .where(and(eq(E.householdId, ctx.householdId), inArray(E.id, [...new Set(ids)])))
    .orderBy(asc(E.serviceDate), asc(E.createdAt));
}

/** The claim an expense belongs to, or null (also null for an expense of another household). */
export async function getClaimForExpense(ctx: TenantContext, expenseId: string): Promise<ClaimRow | null> {
  const CE = schema.claimExpenses;
  const C = schema.claims;
  const rows = await db
    .select({ claim: C })
    .from(CE)
    .innerJoin(C, and(eq(C.id, CE.claimId), eq(C.householdId, ctx.householdId)))
    .where(and(eq(CE.expenseId, expenseId), eq(CE.householdId, ctx.householdId)))
    .limit(1);
  return rows[0]?.claim ?? null;
}

/** First document of the household with this content hash (oldest first, so the answer is stable), or null. */
export async function findDocumentBySha256(ctx: TenantContext, sha256: string): Promise<DocumentRow | null> {
  const D = schema.documents;
  const rows = await db
    .select()
    .from(D)
    .where(and(eq(D.householdId, ctx.householdId), eq(D.sha256, sha256)))
    .orderBy(asc(D.createdAt), asc(D.id))
    .limit(1);
  return rows[0] ?? null;
}

/** Documents attached to any of the given entities of one type (e.g. all files of a basket's expenses), no row cap. */
export async function listDocumentsForEntities(ctx: TenantContext, entityType: string, entityIds: string[]): Promise<DocumentRow[]> {
  if (entityIds.length === 0) return [];
  const D = schema.documents;
  return db
    .select()
    .from(D)
    .where(and(eq(D.householdId, ctx.householdId), eq(D.entityType, entityType), inArray(D.entityId, [...new Set(entityIds)])))
    .orderBy(asc(D.createdAt), asc(D.id));
}

/** GLOBAL catalog: an entitlement by id with its rates and official citations (same shape as getEntitlementByCode). */
export async function getEntitlementWithCitationsById(id: string) {
  const EN = schema.entitlements;
  const R = schema.entitlementRates;
  const rows = await db.select().from(EN).where(eq(EN.id, id)).limit(1);
  const e = rows[0];
  if (!e) return null;
  const [rates, citations] = await Promise.all([
    db.select().from(R).where(eq(R.entitlementId, e.id)).orderBy(asc(R.labelHe), asc(R.validFrom)),
    db
      .select({
        citationId: schema.sourceCitations.id,
        quoteHe: schema.sourceCitations.quoteHe,
        fetchedAt: schema.sourceCitations.fetchedAt,
        url: schema.officialSources.url,
        title: schema.officialSources.title,
      })
      .from(schema.entitlementCitations)
      .innerJoin(schema.sourceCitations, eq(schema.sourceCitations.id, schema.entitlementCitations.citationId))
      .innerJoin(schema.officialSources, eq(schema.officialSources.id, schema.sourceCitations.sourceId))
      .where(eq(schema.entitlementCitations.entitlementId, e.id)),
  ]);
  return { entitlement: e, rates, citations };
}
