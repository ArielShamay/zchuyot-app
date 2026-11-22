import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { and, eq, notInArray, sql } from "drizzle-orm";
import { addDays } from "@/lib/engines/dates";
import { db, schema, type Tx } from "@/server/dal/_shared";
import {
  contactsFileSchema,
  entitlementFileSchema,
  payslipCodesFileSchema,
  type ContactsFile,
  type EntitlementFile,
  type EntitlementRecord,
  type PayslipCodesFile,
} from "./catalog-schema";

/**
 * Importer for catalog/data/*.json (official-catalog format, see catalog/schema/README.md).
 * Idempotent: running twice reports "unchanged" everywhere.
 *  - entitlements: upsert by `code`; new -> published + verified=false; content change -> updated, verified reset to false, review item queued;
 *  - rates: a new version only when the amount / VAT changed; the previous open version gets valid_to = day before the new valid_from;
 *  - sources / citations: upsert by url / (source, quote hash);
 *  - payslip codes + contacts: upsert.
 *  Money: amount x 100 -> integer agorot (percent: x 100 -> basis points).
 */

export type ImportFileReport = { file: string; kind: "entitlements" | "payslip_codes" | "contacts" | "unknown"; status: "ok" | "invalid" | "skipped"; errors: string[] };
export type ImportReport = {
  dir: string;
  files: ImportFileReport[];
  entitlements: { created: number; updated: number; unchanged: number; missing: string[] };
  rates: { created: number; closed: number; corrected: number; unchanged: number };
  sources: { created: number; updated: number };
  citations: { created: number };
  payslipCodes: { created: number; updated: number; unchanged: number };
  contacts: { created: number; updated: number; unchanged: number };
  reviewQueued: number;
  errors: string[];
};

type Manifest = { url: string; final_url?: string | null; title?: string; type?: string; text_path?: string | null; content_sha256?: string | null }[];

const emptyReport = (dir: string): ImportReport => ({
  dir,
  files: [],
  entitlements: { created: 0, updated: 0, unchanged: 0, missing: [] },
  rates: { created: 0, closed: 0, corrected: 0, unchanged: 0 },
  sources: { created: 0, updated: 0 },
  citations: { created: 0 },
  payslipCodes: { created: 0, updated: 0, unchanged: 0 },
  contacts: { created: 0, updated: 0, unchanged: 0 },
  reviewQueued: 0,
  errors: [],
});

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const normQuote = (q: string) => q.replace(/\s+/g, " ").trim();
const toAgorot = (amount: number | null) => (amount === null ? null : Math.round(amount * 100));
const stable = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(stable) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, stable((v as Record<string, unknown>)[k])])) : v ?? null;
/** Deep equality independent of object key order (jsonb does not preserve it). */
const same = (a: unknown, b: unknown) => JSON.stringify(stable(a)) === JSON.stringify(stable(b));

function readManifest(dir: string): Manifest {
  // catalog/data -> catalog/sources/manifest.json
  const p = path.resolve(dir, "..", "sources", "manifest.json");
  try {
    return JSON.parse(fs.readFileSync(p, "utf8")) as Manifest;
  } catch {
    return [];
  }
}

type CitationLike = { url: string; quote_he: string; fetched_at: string; content_sha256: string };

class Importer {
  report: ImportReport;
  private manifest: Manifest;
  private sourceCache = new Map<string, string>();
  constructor(
    private tx: Tx,
    dir: string,
    report: ImportReport,
    private now: Date,
  ) {
    this.report = report;
    this.manifest = readManifest(dir);
  }

  private async upsertSource(c: CitationLike): Promise<string> {
    const cached = this.sourceCache.get(c.url);
    if (cached) return cached;
    const m = this.manifest.find((x) => x.url === c.url || x.final_url === c.url);
    const fetchedAt = new Date(c.fetched_at);
    const existing = (await this.tx.select().from(schema.officialSources).where(eq(schema.officialSources.url, c.url)).limit(1))[0];
    let id: string;
    if (!existing) {
      const [row] = await this.tx
        .insert(schema.officialSources)
        .values({ url: c.url, title: m?.title || null, type: m?.type ?? null, fetchedAt, contentSha256: c.content_sha256, textPath: m?.text_path ?? null })
        .returning({ id: schema.officialSources.id });
      id = row.id;
      this.report.sources.created += 1;
    } else {
      id = existing.id;
      const changed = existing.contentSha256 !== c.content_sha256;
      if (changed || (existing.fetchedAt?.getTime() ?? 0) < fetchedAt.getTime()) {
        await this.tx
          .update(schema.officialSources)
          .set({ fetchedAt, contentSha256: c.content_sha256, title: m?.title || existing.title, textPath: m?.text_path ?? existing.textPath, updatedAt: this.now })
          .where(eq(schema.officialSources.id, id));
        if (changed) {
          await this.tx.insert(schema.catalogReviewQueue).values({ sourceId: id, kind: "changed", details: { url: c.url, oldSha256: existing.contentSha256, newSha256: c.content_sha256 } });
          this.report.reviewQueued += 1;
        }
        this.report.sources.updated += 1;
      }
    }
    this.sourceCache.set(c.url, id);
    return id;
  }

  private async upsertCitation(c: CitationLike): Promise<string> {
    const sourceId = await this.upsertSource(c);
    const quoteKey = sha256(normQuote(c.quote_he));
    const existing = (
      await this.tx
        .select({ id: schema.sourceCitations.id })
        .from(schema.sourceCitations)
        .where(and(eq(schema.sourceCitations.sourceId, sourceId), eq(schema.sourceCitations.quoteKey, quoteKey)))
        .limit(1)
    )[0];
    if (existing) return existing.id;
    const [row] = await this.tx
      .insert(schema.sourceCitations)
      .values({ sourceId, quoteHe: normQuote(c.quote_he), quoteKey, fetchedAt: new Date(c.fetched_at), contentSha256: c.content_sha256 })
      .returning({ id: schema.sourceCitations.id });
    this.report.citations.created += 1;
    return row.id;
  }

  async entitlementFile(file: EntitlementFile): Promise<string[]> {
    const codes: string[] = [];
    for (const rec of file.entitlements) {
      codes.push(rec.code);
      await this.entitlement(rec, file.generated_at);
    }
    return codes;
  }

  private async entitlement(rec: EntitlementRecord, generatedAt: string) {
    const fields = {
      nameHe: rec.name_he,
      area: rec.area,
      paymentModel: rec.payment_model,
      summaryHe: rec.summary_he,
      eligibilityHe: rec.eligibility_he,
      eligibilityRules: rec.eligibility_rules as Record<string, unknown>,
      requiredDocumentsHe: rec.required_documents_he,
      howToApplyHe: rec.how_to_apply_he,
      submissionChannel: rec.submission_channel,
      deadlineHe: rec.deadline_he ?? null,
      deadlineRule: rec.deadline_rule ?? null,
      paysInMonth: rec.pays_in_month ?? null,
      payslipCode: rec.payslip_code ?? null,
      priorApprovalRequired: rec.prior_approval_required,
      notesHe: rec.notes_he ?? null,
    };
    const E = schema.entitlements;
    const existing = (await this.tx.select().from(E).where(eq(E.code, rec.code)).limit(1))[0];
    let entitlementId: string;
    if (!existing) {
      const [row] = await this.tx.insert(E).values({ code: rec.code, ...fields, status: "published", verified: false }).returning({ id: E.id });
      entitlementId = row.id;
      this.report.entitlements.created += 1;
    } else {
      entitlementId = existing.id;
      const changedFields = (Object.keys(fields) as (keyof typeof fields)[]).filter((k) => !same(existing[k], fields[k]));
      if (changedFields.length > 0) {
        await this.tx.update(E).set({ ...fields, verified: false, verifiedBy: null, verifiedAt: null, updatedAt: this.now }).where(eq(E.id, entitlementId));
        await this.tx.insert(schema.catalogReviewQueue).values({ kind: "changed", details: { code: rec.code, changedFields } });
        this.report.reviewQueued += 1;
        this.report.entitlements.updated += 1;
      } else this.report.entitlements.unchanged += 1;
    }

    // citations
    const citationIds = new Map<string, string>();
    for (const c of rec.citations) citationIds.set(c.id, await this.upsertCitation(c));
    const ids = [...citationIds.values()];
    for (const cid of ids) await this.tx.insert(schema.entitlementCitations).values({ entitlementId, citationId: cid }).onConflictDoNothing();
    await this.tx.delete(schema.entitlementCitations).where(and(eq(schema.entitlementCitations.entitlementId, entitlementId), notInArray(schema.entitlementCitations.citationId, ids)));

    await this.rates(entitlementId, rec, citationIds, generatedAt.slice(0, 10));
  }

  private async rates(entitlementId: string, rec: EntitlementRecord, citationIds: Map<string, string>, generatedDay: string) {
    const R = schema.entitlementRates;
    const rows = await this.tx.select().from(R).where(eq(R.entitlementId, entitlementId));
    for (const r of rec.rates) {
      const amount = toAgorot(r.amount);
      const sub = r.subcategory ?? null;
      const citationId = citationIds.get(r.citation_id) ?? null;
      const sameKey = rows.filter((x) => x.labelHe === r.label_he && (x.subcategory ?? null) === sub && x.unit === r.unit);
      if (r.valid_from) {
        const cand = sameKey.find((x) => x.validFrom === r.valid_from);
        if (!cand) {
          const [row] = await this.tx.insert(R).values({ entitlementId, labelHe: r.label_he, amountAgorot: amount, unit: r.unit, vat: r.vat, subcategory: sub, validFrom: r.valid_from, validTo: r.valid_to ?? null, citationId, createdBy: "import" }).returning();
          rows.push(row);
          this.report.rates.created += 1;
        } else if (cand.amountAgorot !== amount || cand.vat !== r.vat || (cand.validTo ?? null) !== (r.valid_to ?? null)) {
          await this.tx.update(R).set({ amountAgorot: amount, vat: r.vat, validTo: r.valid_to ?? null, citationId }).where(eq(R.id, cand.id));
          this.report.rates.corrected += 1;
        } else this.report.rates.unchanged += 1;
        continue;
      }
      const open = sameKey.filter((x) => x.validTo === null).sort((a, b) => (b.validFrom ?? "").localeCompare(a.validFrom ?? ""))[0];
      if (!open) {
        const [row] = await this.tx.insert(R).values({ entitlementId, labelHe: r.label_he, amountAgorot: amount, unit: r.unit, vat: r.vat, subcategory: sub, validFrom: null, validTo: r.valid_to ?? null, citationId, createdBy: "import" }).returning();
        rows.push(row);
        this.report.rates.created += 1;
      } else if (open.amountAgorot === amount && open.vat === r.vat) {
        this.report.rates.unchanged += 1;
      } else if (open.validFrom !== null && open.validFrom >= generatedDay) {
        await this.tx.update(R).set({ amountAgorot: amount, vat: r.vat, citationId }).where(eq(R.id, open.id));
        this.report.rates.corrected += 1;
      } else {
        await this.tx.update(R).set({ validTo: addDays(generatedDay, -1) }).where(eq(R.id, open.id));
        open.validTo = addDays(generatedDay, -1);
        const [row] = await this.tx.insert(R).values({ entitlementId, labelHe: r.label_he, amountAgorot: amount, unit: r.unit, vat: r.vat, subcategory: sub, validFrom: generatedDay, validTo: null, citationId, createdBy: "import" }).returning();
        rows.push(row);
        this.report.rates.closed += 1;
        this.report.rates.created += 1;
      }
    }
  }

  async payslipCodes(file: PayslipCodesFile) {
    const T = schema.payslipCodes;
    for (const c of file.codes) {
      const citationId = await this.upsertCitation(c.citation);
      const existing = (await this.tx.select().from(T).where(eq(T.code, c.code)).limit(1))[0];
      if (!existing) {
        await this.tx.insert(T).values({ code: c.code, labelHe: c.label_he, descriptionHe: c.description_he ?? null, citationId });
        this.report.payslipCodes.created += 1;
      } else if (existing.labelHe !== c.label_he || (existing.descriptionHe ?? null) !== (c.description_he ?? null) || existing.citationId !== citationId) {
        await this.tx.update(T).set({ labelHe: c.label_he, descriptionHe: c.description_he ?? null, citationId, updatedAt: this.now }).where(eq(T.id, existing.id));
        this.report.payslipCodes.updated += 1;
      } else this.report.payslipCodes.unchanged += 1;
    }
  }

  async contacts(file: ContactsFile) {
    const T = schema.officialContacts;
    for (const c of file.contacts) {
      const citationId = await this.upsertCitation(c.citation);
      const existing = (await this.tx.select().from(T).where(and(eq(T.kind, c.kind), eq(T.value, c.value))).limit(1))[0];
      if (!existing) {
        await this.tx.insert(T).values({ labelHe: c.label_he, kind: c.kind, value: c.value, hoursHe: c.hours_he ?? null, district: c.district ?? null, citationId });
        this.report.contacts.created += 1;
      } else if (existing.labelHe !== c.label_he || (existing.hoursHe ?? null) !== (c.hours_he ?? null) || (existing.district ?? null) !== (c.district ?? null) || existing.citationId !== citationId) {
        await this.tx.update(T).set({ labelHe: c.label_he, hoursHe: c.hours_he ?? null, district: c.district ?? null, citationId, updatedAt: this.now }).where(eq(T.id, existing.id));
        this.report.contacts.updated += 1;
      } else this.report.contacts.unchanged += 1;
    }
  }
}

function issuesOf(error: { issues: { path: PropertyKey[]; message: string }[] }): string[] {
  return error.issues.slice(0, 20).map((i) => `${i.path.map(String).join(".") || "(root)"}: ${i.message}`);
}

/** Imports every catalog/data/*.json (files starting with "_" are skipped). Never throws for bad content: see report.errors. */
export async function importCatalog(opts: { dir?: string; now?: Date } = {}): Promise<ImportReport> {
  const dir = path.resolve(/*turbopackIgnore: true*/ opts.dir ?? path.join(process.cwd(), "catalog", "data"));
  const now = opts.now ?? new Date();
  const report = emptyReport(dir);
  if (!fs.existsSync(/*turbopackIgnore: true*/ dir)) {
    report.errors.push(`Directory not found: ${dir}`);
    return report;
  }
  const names = fs.readdirSync(/*turbopackIgnore: true*/ dir).filter((f) => f.endsWith(".json")).sort();
  const seenCodes = new Map<string, string>();
  const importedCodes: string[] = [];
  let importedEntitlementFiles = 0;

  for (const name of names) {
    if (name.startsWith("_")) {
      report.files.push({ file: name, kind: "unknown", status: "skipped", errors: [] });
      continue;
    }
    let raw: unknown;
    try {
      raw = JSON.parse(fs.readFileSync(path.join(/*turbopackIgnore: true*/ dir, name), "utf8"));
    } catch (e) {
      report.files.push({ file: name, kind: "unknown", status: "invalid", errors: [`invalid JSON: ${(e as Error).message}`] });
      continue;
    }
    const kind = name === "payslip_codes.json" ? "payslip_codes" : name === "contacts.json" ? "contacts" : "entitlements";
    const parsed =
      kind === "payslip_codes" ? payslipCodesFileSchema.safeParse(raw) : kind === "contacts" ? contactsFileSchema.safeParse(raw) : entitlementFileSchema.safeParse(raw);
    if (!parsed.success) {
      report.files.push({ file: name, kind, status: "invalid", errors: issuesOf(parsed.error) });
      continue;
    }
    if (kind === "entitlements") {
      const f = parsed.data as EntitlementFile;
      const dupes = f.entitlements.map((e) => e.code).filter((c) => seenCodes.has(c) || f.entitlements.filter((x) => x.code === c).length > 1);
      if (dupes.length) {
        report.files.push({ file: name, kind, status: "invalid", errors: [`duplicate code(s): ${[...new Set(dupes)].join(", ")}`] });
        continue;
      }
      f.entitlements.forEach((e) => seenCodes.set(e.code, name));
    }
    try {
      await db.transaction(async (tx) => {
        const imp = new Importer(tx, dir, report, now);
        if (kind === "entitlements") importedCodes.push(...(await imp.entitlementFile(parsed.data as EntitlementFile)));
        else if (kind === "payslip_codes") await imp.payslipCodes(parsed.data as PayslipCodesFile);
        else await imp.contacts(parsed.data as ContactsFile);
      });
      if (kind === "entitlements") importedEntitlementFiles += 1;
      report.files.push({ file: name, kind, status: "ok", errors: [] });
    } catch (e) {
      report.files.push({ file: name, kind, status: "invalid", errors: [`import failed: ${(e as Error).message}`] });
    }
  }

  // entitlements that exist in the DB but are no longer in any file -> queue once for human review (never auto-archived)
  if (importedEntitlementFiles > 0) {
    const all = await db.select({ code: schema.entitlements.code, status: schema.entitlements.status }).from(schema.entitlements);
    const missing = all.filter((e) => e.status !== "archived" && !importedCodes.includes(e.code)).map((e) => e.code);
    report.entitlements.missing = missing;
    for (const code of missing) {
      const open = await db
        .select({ id: schema.catalogReviewQueue.id })
        .from(schema.catalogReviewQueue)
        .where(and(eq(schema.catalogReviewQueue.kind, "missing"), eq(schema.catalogReviewQueue.status, "open"), sql`${schema.catalogReviewQueue.details}->>'code' = ${code}`))
        .limit(1);
      if (open.length === 0) {
        await db.insert(schema.catalogReviewQueue).values({ kind: "missing", details: { code } });
        report.reviewQueued += 1;
      }
    }
  }
  report.errors.push(...report.files.filter((f) => f.status === "invalid").flatMap((f) => f.errors.map((e) => `${f.file}: ${e}`)));
  return report;
}

export function formatImportReport(r: ImportReport): string {
  const lines = [`Catalog import from ${r.dir}`];
  if (r.files.length === 0 || r.files.every((f) => f.status === "skipped")) lines.push("  no catalog files to import (catalog/data is empty)");
  for (const f of r.files) lines.push(`  ${f.status === "ok" ? "ok     " : f.status === "skipped" ? "skipped" : "INVALID"} ${f.file} (${f.kind})${f.errors.length ? "\n      " + f.errors.join("\n      ") : ""}`);
  lines.push(
    `  entitlements: +${r.entitlements.created} ~${r.entitlements.updated} =${r.entitlements.unchanged} missing:${r.entitlements.missing.length}`,
    `  rates: +${r.rates.created} (closed previous ${r.rates.closed}) corrected ${r.rates.corrected} =${r.rates.unchanged}`,
    `  sources: +${r.sources.created} ~${r.sources.updated}; citations +${r.citations.created}`,
    `  payslip codes: +${r.payslipCodes.created} ~${r.payslipCodes.updated} =${r.payslipCodes.unchanged}; contacts: +${r.contacts.created} ~${r.contacts.updated} =${r.contacts.unchanged}`,
    `  review queue items added: ${r.reviewQueued}`,
  );
  return lines.join("\n");
}
