import { createHash } from "node:crypto";
import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { CATALOG_STATUSES, RATE_UNITS, VAT_MODES } from "@/db/schema/domain-enums";
import { addDays, isIsoDate } from "@/lib/engines/dates";
import { getEntitlementByCode, setEntitlementReview, type EntitlementRow, type RateRow } from "@/server/dal/catalog";
import { conflict, invalid, notFound } from "@/server/dal/errors";
import { CHANNELS, deadlineRuleSchema, eligibilityRulesSchema } from "@/server/services/catalog-schema";
import { appendAdminAudit, readAdminAudit } from "./audit";
import { normWs, verifyCitation } from "./citation";
import { assertEditor, assertEditorWrite, type PlatformActor } from "./guards";
import { readSnapshotText } from "./sources";

export type AdminEntitlementFilters = {
  q?: string;
  area?: string;
  paymentModel?: string;
  status?: string;
  verified?: "yes" | "no";
  hasAmounts?: "yes" | "no";
};

export type AdminEntitlementRow = EntitlementRow & { ratesCount: number; amountsCount: number };

export async function listAdminEntitlements(actor: PlatformActor, f: AdminEntitlementFilters = {}): Promise<AdminEntitlementRow[]> {
  assertEditor(actor);
  const ents = await db.select().from(schema.entitlements).orderBy(asc(schema.entitlements.area), asc(schema.entitlements.nameHe));
  const rates = ents.length
    ? await db.select({ entitlementId: schema.entitlementRates.entitlementId, amount: schema.entitlementRates.amountAgorot }).from(schema.entitlementRates)
    : [];
  const counts = new Map<string, { n: number; a: number }>();
  for (const r of rates) {
    const c = counts.get(r.entitlementId) ?? { n: 0, a: 0 };
    c.n += 1;
    if (r.amount !== null) c.a += 1;
    counts.set(r.entitlementId, c);
  }
  const q = f.q?.trim().toLowerCase();
  return ents
    .map((e) => ({ ...e, ratesCount: counts.get(e.id)?.n ?? 0, amountsCount: counts.get(e.id)?.a ?? 0 }))
    .filter((e) => {
      if (q && !`${e.nameHe} ${e.code} ${e.summaryHe}`.toLowerCase().includes(q)) return false;
      if (f.area && e.area !== f.area) return false;
      if (f.paymentModel && e.paymentModel !== f.paymentModel) return false;
      if (f.status && e.status !== f.status) return false;
      if (f.verified === "yes" && !e.verified) return false;
      if (f.verified === "no" && e.verified) return false;
      if (f.hasAmounts === "yes" && e.amountsCount === 0) return false;
      if (f.hasAmounts === "no" && e.amountsCount > 0) return false;
      return true;
    });
}

export type VerificationInfo = { verifiedBy: string | null; at: string | null } | null;

/** Who/when verified, straight from `entitlements.verified_by/at` (null when not verified). */
export function verificationOf(e: Pick<EntitlementRow, "verified" | "verifiedBy" | "verifiedAt">): VerificationInfo {
  return e.verified ? { verifiedBy: e.verifiedBy, at: e.verifiedAt ? e.verifiedAt.toISOString() : null } : null;
}

export async function getAdminEntitlement(actor: PlatformActor, code: string) {
  assertEditor(actor);
  const res = await getEntitlementByCode(code);
  if (!res) return null;
  return {
    ...res,
    verification: verificationOf(res.entitlement),
    history: await readAdminAudit({ entityType: "entitlement", entityId: code, limit: 30 }),
  };
}

// ---------------------------------------------------------------- content edit

const nullableStr = z
  .string()
  .trim()
  .nullable()
  .transform((s) => (s === "" ? null : s));

export const entitlementPatchSchema = z.strictObject({
  nameHe: z.string().trim().min(1, "שם הזכות הוא שדה חובה."),
  summaryHe: z.string().trim(),
  eligibilityHe: z.string().trim(),
  eligibilityRules: eligibilityRulesSchema,
  requiredDocumentsHe: z.array(z.string().trim().min(1)),
  howToApplyHe: z.string().trim(),
  submissionChannel: z.enum(CHANNELS).nullable(),
  deadlineHe: nullableStr,
  deadlineRule: deadlineRuleSchema.nullable(),
  paysInMonth: z.number().int().min(1).max(12).nullable(),
  payslipCode: z.string().trim().min(1).nullable(),
  priorApprovalRequired: z.boolean().nullable(),
  notesHe: nullableStr,
});
export type EntitlementPatch = z.infer<typeof entitlementPatchSchema>;

const stable = (v: unknown): unknown =>
  Array.isArray(v)
    ? v.map(stable)
    : v && typeof v === "object"
      ? Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, stable((v as Record<string, unknown>)[k])]))
      : (v ?? null);
export const sameValue = (a: unknown, b: unknown) => JSON.stringify(stable(a)) === JSON.stringify(stable(b));

/** Edits official-text fields. Any change resets `verified` (a human must re-check against the source). */
export async function updateEntitlementContent(actor: PlatformActor, code: string, input: unknown) {
  assertEditorWrite(actor);
  const parsed = entitlementPatchSchema.safeParse(input);
  if (!parsed.success) throw invalid(parsed.error.issues[0]?.message ?? "הנתונים שהוזנו לא תקינים.");
  const patch = parsed.data;
  const [existing] = await db.select().from(schema.entitlements).where(eq(schema.entitlements.code, code)).limit(1);
  if (!existing) throw notFound("הזכות");
  const changed = (Object.keys(patch) as (keyof EntitlementPatch)[]).filter((k) => !sameValue(existing[k], patch[k]));
  if (changed.length === 0) return { entitlement: existing, changed: [] as string[] };
  const [row] = await db
    .update(schema.entitlements)
    .set({ ...patch, verified: false, verifiedBy: null, verifiedAt: null, updatedAt: new Date() })
    .where(eq(schema.entitlements.id, existing.id))
    .returning();
  await appendAdminAudit({
    actorUserId: actor.userId,
    actorRole: actor.platformRole,
    action: "entitlement.update",
    entityType: "entitlement",
    entityId: code,
    before: Object.fromEntries(changed.map((k) => [k, existing[k]])),
    after: Object.fromEntries(changed.map((k) => [k, patch[k]])),
  });
  return { entitlement: row, changed: changed as string[] };
}

// ---------------------------------------------------------------- review / publish

export async function markVerified(actor: PlatformActor, code: string, verified: boolean) {
  assertEditorWrite(actor);
  if (verified) {
    const res = await getEntitlementByCode(code);
    if (!res) throw notFound("הזכות");
    if (res.citations.length === 0) throw invalid("אי אפשר לאמת זכות בלי ציטוט רשמי.");
  }
  const [row] = await db
    .update(schema.entitlements)
    .set(verified ? { verified: true, verifiedBy: actor.userId, verifiedAt: new Date(), updatedAt: new Date() } : { verified: false, verifiedBy: null, verifiedAt: null, updatedAt: new Date() })
    .where(eq(schema.entitlements.code, code))
    .returning();
  if (!row) throw notFound("הזכות");
  await appendAdminAudit({
    actorUserId: actor.userId,
    actorRole: actor.platformRole,
    action: verified ? "entitlement.verify" : "entitlement.unverify",
    entityType: "entitlement",
    entityId: code,
    after: { verified },
  });
  return row;
}

export async function setEntitlementStatus(actor: PlatformActor, code: string, status: EntitlementRow["status"]) {
  assertEditorWrite(actor);
  if (!CATALOG_STATUSES.includes(status)) throw invalid("סטטוס לא מוכר.");
  const before = await getEntitlementByCode(code);
  if (!before) throw notFound("הזכות");
  const row = await setEntitlementReview(actor, code, { status });
  await appendAdminAudit({
    actorUserId: actor.userId,
    actorRole: actor.platformRole,
    action: "entitlement.status",
    entityType: "entitlement",
    entityId: code,
    before: { status: before.entitlement.status },
    after: { status },
  });
  return row;
}

// ---------------------------------------------------------------- rates

export const rateInputSchema = z.object({
  labelHe: z.string().trim().min(1, "צריך להזין שם לתעריף."),
  amount: z.number().finite().min(0, "הסכום לא יכול להיות שלילי.").nullable(),
  unit: z.enum(RATE_UNITS),
  vat: z.enum(VAT_MODES),
  subcategory: z
    .string()
    .trim()
    .nullable()
    .transform((s) => (s ? s : null)),
  validFrom: z.string().refine(isIsoDate, "תאריך תחילה לא תקין."),
  sourceId: z.string().uuid("צריך לבחור מקור רשמי."),
  quote: z.string(),
});
export type RateInput = z.infer<typeof rateInputSchema>;

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/**
 * Adds a new rate version. Requires an official citation: a source from official_sources plus a quote that is a verbatim
 * substring of the saved snapshot and contains the amount. The previous open version of the same price line
 * (label + subcategory + unit) is closed the day before `validFrom`.
 */
export async function addRateVersion(actor: PlatformActor, code: string, input: unknown) {
  assertEditorWrite(actor);
  const parsed = rateInputSchema.safeParse(input);
  if (!parsed.success) throw invalid(parsed.error.issues[0]?.message ?? "הנתונים שהוזנו לא תקינים.");
  const r = parsed.data;
  const [ent] = await db.select().from(schema.entitlements).where(eq(schema.entitlements.code, code)).limit(1);
  if (!ent) throw notFound("הזכות");
  const [source] = await db.select().from(schema.officialSources).where(eq(schema.officialSources.id, r.sourceId)).limit(1);
  if (!source) throw notFound("המקור הרשמי");
  const text = readSnapshotText(source.textPath);
  if (text === null) throw invalid("אין עמוד שמור לטקסט של המקור הזה, ולכן אי אפשר לאמת ציטוט ממנו.");
  const check = verifyCitation(text, r.quote, r.amount);
  if (!check.ok) throw invalid(check.error);

  const amountAgorot = r.amount === null ? null : Math.round(r.amount * 100);
  const quoteKey = sha256(normWs(check.quote));
  return db.transaction(async (tx) => {
    const R = schema.entitlementRates;
    const same = (await tx.select().from(R).where(eq(R.entitlementId, ent.id))).filter(
      (x) => x.labelHe === r.labelHe && (x.subcategory ?? null) === r.subcategory && x.unit === r.unit,
    );
    if (same.some((x) => x.validFrom === r.validFrom)) throw conflict("כבר קיימת גרסה של התעריף הזה עם אותו תאריך תחילה.");
    const open = same.filter((x) => x.validTo === null).sort((a, b) => (b.validFrom ?? "").localeCompare(a.validFrom ?? ""))[0];
    if (open?.validFrom && open.validFrom >= r.validFrom) {
      throw conflict("קיימת גרסה פתוחה שמתחילה באותו תאריך או אחריו. צריך לסגור או לתקן אותה קודם.");
    }
    let closed: { id: string; validTo: string } | null = null;
    if (open) {
      const validTo = addDays(r.validFrom, -1);
      await tx.update(R).set({ validTo }).where(eq(R.id, open.id));
      closed = { id: open.id, validTo };
    }
    const C = schema.sourceCitations;
    let [cit] = await tx.select({ id: C.id }).from(C).where(and(eq(C.sourceId, source.id), eq(C.quoteKey, quoteKey))).limit(1);
    if (!cit) {
      [cit] = await tx
        .insert(C)
        .values({ sourceId: source.id, quoteHe: check.quote, quoteKey, fetchedAt: source.fetchedAt, contentSha256: source.contentSha256 })
        .returning({ id: C.id });
    }
    await tx.insert(schema.entitlementCitations).values({ entitlementId: ent.id, citationId: cit.id }).onConflictDoNothing();
    const [row] = await tx
      .insert(R)
      .values({
        entitlementId: ent.id,
        labelHe: r.labelHe,
        amountAgorot,
        unit: r.unit,
        vat: r.vat,
        subcategory: r.subcategory,
        validFrom: r.validFrom,
        validTo: null,
        citationId: cit.id,
        createdBy: `admin:${actor.userId}`,
      })
      .returning();
    await tx.update(schema.entitlements).set({ verified: false, verifiedBy: null, verifiedAt: null, updatedAt: new Date() }).where(eq(schema.entitlements.id, ent.id));
    await appendAdminAudit({
      actorUserId: actor.userId,
      actorRole: actor.platformRole,
      action: "rate.add",
      entityType: "entitlement",
      entityId: code,
      before: closed ? { closedRate: closed } : null,
      after: {
        rateId: row.id,
        labelHe: r.labelHe,
        amountAgorot,
        unit: r.unit,
        vat: r.vat,
        subcategory: r.subcategory,
        validFrom: r.validFrom,
        sourceUrl: source.url,
        quote: check.quote,
      },
    }, tx as never);
    return { rate: row, closed };
  });
}

export async function closeRateVersion(actor: PlatformActor, code: string, rateId: string, validTo: string) {
  assertEditorWrite(actor);
  if (!isIsoDate(validTo)) throw invalid("תאריך סיום לא תקין.");
  const [ent] = await db.select({ id: schema.entitlements.id }).from(schema.entitlements).where(eq(schema.entitlements.code, code)).limit(1);
  if (!ent) throw notFound("הזכות");
  const R = schema.entitlementRates;
  const [rate] = await db.select().from(R).where(and(eq(R.id, rateId), eq(R.entitlementId, ent.id))).limit(1);
  if (!rate) throw notFound("התעריף");
  if (rate.validTo) throw conflict("הגרסה הזו כבר סגורה.");
  if (rate.validFrom && validTo < rate.validFrom) throw invalid("תאריך הסיום לא יכול להיות לפני תאריך התחילה.");
  const [row] = await db.update(R).set({ validTo }).where(eq(R.id, rateId)).returning();
  await db.update(schema.entitlements).set({ verified: false, verifiedBy: null, verifiedAt: null, updatedAt: new Date() }).where(eq(schema.entitlements.id, ent.id));
  await appendAdminAudit({
    actorUserId: actor.userId,
    actorRole: actor.platformRole,
    action: "rate.close",
    entityType: "entitlement",
    entityId: code,
    before: { rateId, validTo: null },
    after: { rateId, validTo },
  });
  return row;
}

// ---------------------------------------------------------------- overview stats

export type CatalogStats = {
  total: number;
  byArea: Record<string, number>;
  byPaymentModel: Record<string, number>;
  byStatus: Record<string, number>;
  withAmounts: number;
  withAmountsPercent: number;
  unverified: number;
  openReview: number;
};

export async function getCatalogStats(actor: PlatformActor): Promise<CatalogStats> {
  assertEditor(actor);
  const rows = await listAdminEntitlements(actor);
  const count = (key: (e: AdminEntitlementRow) => string) =>
    rows.reduce<Record<string, number>>((m, e) => {
      m[key(e)] = (m[key(e)] ?? 0) + 1;
      return m;
    }, {});
  const withAmounts = rows.filter((e) => e.amountsCount > 0).length;
  const [open] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.catalogReviewQueue)
    .where(eq(schema.catalogReviewQueue.status, "open"));
  return {
    total: rows.length,
    byArea: count((e) => e.area),
    byPaymentModel: count((e) => e.paymentModel),
    byStatus: count((e) => e.status),
    withAmounts,
    withAmountsPercent: rows.length ? Math.round((withAmounts / rows.length) * 100) : 0,
    unverified: rows.filter((e) => !e.verified).length,
    openReview: open?.n ?? 0,
  };
}

export type { RateRow };
