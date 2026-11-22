import { and, eq } from "drizzle-orm";
import type { AnyPgColumn, PgTable } from "drizzle-orm/pg-core";
import { db, schema, type Db } from "@/db";
import { canWrite, type TenantContext } from "@/lib/tenant";
import { forbidden, notFound } from "./errors";

export type { TenantContext };
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type Executor = Db | Tx;

export { db, schema };

/** Throws `forbidden` for read-only helpers. Call at the top of every mutating DAL function. */
export function assertWrite(ctx: TenantContext): void {
  if (!canWrite(ctx)) throw forbidden("יש לך הרשאת צפייה בלבד, ולכן אי אפשר לשנות נתונים.");
}

export function assertOwner(ctx: TenantContext): void {
  if (ctx.role !== "owner") throw forbidden("רק בעל משק הבית יכול לבצע את הפעולה הזו.");
}

type OwnedTable = PgTable & { id: AnyPgColumn; householdId: AnyPgColumn };

/** Verifies that a referenced row belongs to the caller's household (blocks cross-tenant foreign keys). */
export async function assertOwned(ex: Executor, ctx: TenantContext, table: OwnedTable, id: string | null | undefined, label: string): Promise<void> {
  if (!id) return;
  const rows = await ex
    .select({ id: table.id })
    .from(table as PgTable)
    .where(and(eq(table.id, id), eq(table.householdId, ctx.householdId)))
    .limit(1);
  if (rows.length === 0) throw notFound(label);
}

const ENTITY_TABLES: Record<string, [OwnedTable, string]> = {
  provider: [schema.providers, "הספק"],
  expense: [schema.expenses, "ההוצאה"],
  claim: [schema.claims, "הבקשה"],
  approval: [schema.approvals, "האישור"],
  payslip: [schema.payslips, "התלוש"],
  payment: [schema.payments, "התשלום"],
  inquiry: [schema.inquiries, "הפנייה"],
  family_member: [schema.familyMembers, "בן המשפחה"],
};

/**
 * Polymorphic references (documents.entity_*, tasks.related_*) have no foreign key: for the entity types we know,
 * verify the row belongs to the caller's household. Unknown types (e.g. global catalog "entitlement") are not checked.
 */
export async function assertEntityRef(ex: Executor, ctx: TenantContext, entityType: string | null | undefined, entityId: string | null | undefined): Promise<void> {
  if (!entityType || !entityId) return;
  const t = ENTITY_TABLES[entityType];
  if (t) await assertOwned(ex, ctx, t[0], entityId, t[1]);
}

export async function audit(
  ex: Executor,
  ctx: TenantContext,
  action: string,
  entityType: string,
  entityId: string | null,
  before: unknown,
  after: unknown,
): Promise<void> {
  await ex.insert(schema.auditLog).values({
    householdId: ctx.householdId,
    actorUserId: ctx.userId,
    action,
    entityType,
    entityId,
    before: before === undefined ? null : JSON.parse(JSON.stringify(before)),
    after: after === undefined ? null : JSON.parse(JSON.stringify(after)),
  });
}

export function first<T>(rows: T[], what = "הפריט"): T {
  if (rows.length === 0) throw notFound(what);
  return rows[0];
}

/** Drop undefined keys so partial updates never overwrite with undefined. */
export function defined<T extends Record<string, unknown>>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}

export type Page = { limit?: number; offset?: number };
export const pageOf = (p: Page | undefined, def = 200) => ({ limit: Math.min(p?.limit ?? def, 1000), offset: p?.offset ?? 0 });

export function toIso(d: Date): string {
  return d.toISOString().slice(0, 10);
}
