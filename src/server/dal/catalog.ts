import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { CatalogEntitlement, RateInput } from "@/lib/engines";
import { db, schema } from "./_shared";
import { forbidden, notFound } from "./errors";
import { DEMO_ADMIN_READ_ONLY, DEMO_USER_ID } from "@/server/demo";

/**
 * GLOBAL catalog reads (no tenant data). Every household sees the same official catalog, so these
 * functions take no TenantContext. Writes happen only in services/catalog-import.ts and the admin functions below.
 */
const EN = schema.entitlements;
const R = schema.entitlementRates;

export type EntitlementRow = typeof EN.$inferSelect;
export type RateRow = typeof R.$inferSelect;

export async function listEntitlements(f: { area?: string; status?: EntitlementRow["status"][]; paymentModel?: EntitlementRow["paymentModel"] } = {}) {
  const conds = [inArray(EN.status, f.status ?? ["published"])];
  if (f.area) conds.push(eq(EN.area, f.area));
  if (f.paymentModel) conds.push(eq(EN.paymentModel, f.paymentModel));
  return db.select().from(EN).where(and(...conds)).orderBy(asc(EN.area), asc(EN.nameHe));
}

export async function getEntitlementById(id: string) {
  const rows = await db.select().from(EN).where(eq(EN.id, id)).limit(1);
  return rows[0] ?? null;
}

/** Entitlement with all rate versions and its official citations (source URL + verbatim quote). */
/** Like getEntitlementByCode, but only published entries (everything outside the admin area uses this). */
export async function getPublishedEntitlementByCode(code: string) {
  const res = await getEntitlementByCode(code);
  return res && res.entitlement.status === "published" ? res : null;
}

export async function getEntitlementByCode(code: string) {
  const rows = await db.select().from(EN).where(eq(EN.code, code)).limit(1);
  if (rows.length === 0) return null;
  const e = rows[0];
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

export async function listRates(entitlementId: string) {
  return db.select().from(R).where(eq(R.entitlementId, entitlementId)).orderBy(asc(R.labelHe), desc(R.validFrom));
}

export function toRateInput(r: RateRow): RateInput {
  return { id: r.id, labelHe: r.labelHe, amountAgorot: r.amountAgorot, unit: r.unit, vat: r.vat, subcategory: r.subcategory, validFrom: r.validFrom, validTo: r.validTo };
}

export function toCatalogEntitlement(e: EntitlementRow, rates: RateRow[]): CatalogEntitlement {
  return {
    id: e.id,
    code: e.code,
    nameHe: e.nameHe,
    area: e.area,
    paymentModel: e.paymentModel,
    eligibilityRules: (e.eligibilityRules ?? {}) as CatalogEntitlement["eligibilityRules"],
    deadlineRule: e.deadlineRule,
    paysInMonth: e.paysInMonth,
    payslipCode: e.payslipCode,
    rates: rates.map(toRateInput),
  };
}

/** The catalog in the shape the pure engines consume (published entitlements + all their rate versions). */
export async function loadCatalogForEngines(statuses: EntitlementRow["status"][] = ["published"]): Promise<CatalogEntitlement[]> {
  const ents = await db.select().from(EN).where(inArray(EN.status, statuses)).orderBy(asc(EN.code));
  if (ents.length === 0) return [];
  const rates = await db.select().from(R).where(inArray(R.entitlementId, ents.map((e) => e.id)));
  const byEnt = new Map<string, RateRow[]>();
  for (const r of rates) byEnt.set(r.entitlementId, [...(byEnt.get(r.entitlementId) ?? []), r]);
  return ents.map((e) => toCatalogEntitlement(e, byEnt.get(e.id) ?? []));
}

export async function listPayslipCodes() {
  return db.select().from(schema.payslipCodes).orderBy(asc(schema.payslipCodes.code));
}

export async function listOfficialContacts() {
  return db.select().from(schema.officialContacts).orderBy(asc(schema.officialContacts.kind), asc(schema.officialContacts.labelHe));
}

// ---------------- admin (platform role content_editor | admin) ----------------

/** `readOnly`: the shared demo account (also detected by its fixed user id): may read admin screens, never change them. */
export type PlatformActor = { userId: string; platformRole: string; readOnly?: boolean };
function assertContentEditor(a: PlatformActor) {
  if (a.platformRole !== "admin" && a.platformRole !== "content_editor") throw forbidden("הפעולה זמינה למנהלי תוכן בלבד.");
}
function assertContentEditorWrite(a: PlatformActor) {
  assertContentEditor(a);
  if (a.readOnly === true || a.userId === DEMO_USER_ID) throw forbidden(DEMO_ADMIN_READ_ONLY);
}

export async function listReviewQueue(actor: PlatformActor, status: "open" | "resolved" = "open") {
  assertContentEditor(actor);
  return db.select().from(schema.catalogReviewQueue).where(eq(schema.catalogReviewQueue.status, status)).orderBy(desc(schema.catalogReviewQueue.createdAt));
}

export async function resolveReviewItem(actor: PlatformActor, id: string, now: Date = new Date()) {
  assertContentEditorWrite(actor);
  const [row] = await db
    .update(schema.catalogReviewQueue)
    .set({ status: "resolved", resolvedBy: actor.userId, resolvedAt: now })
    .where(eq(schema.catalogReviewQueue.id, id))
    .returning();
  if (!row) throw notFound("הפריט בתור הסקירה");
  return row;
}

/** Human review: flips `verified` (and optionally publishes / archives). */
export async function setEntitlementReview(actor: PlatformActor, code: string, patch: { verified?: boolean; status?: EntitlementRow["status"] }) {
  assertContentEditorWrite(actor);
  const [row] = await db.update(EN).set({ ...patch, updatedAt: new Date() }).where(eq(EN.code, code)).returning();
  if (!row) throw notFound("הזכות");
  return row;
}
