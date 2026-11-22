import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { schema } from "@/db";
import { setupTestDb, type TestDb } from "@/test/db";
import { loadCatalogForEngines } from "@/server/dal/catalog";
import { formatImportReport, importCatalog } from "./catalog-import";
import { entitlementFileSchema } from "./catalog-schema";

const FIXTURE = path.resolve(__dirname, "__fixtures__/catalog");
let t: TestDb;
let work: string;

function copyDir(src: string, dst: string) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    if (e.isDirectory()) copyDir(path.join(src, e.name), path.join(dst, e.name));
    else fs.copyFileSync(path.join(src, e.name), path.join(dst, e.name));
  }
}
function rmDir(dir: string) {
  if (!fs.existsSync(dir)) return;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) (e.isDirectory() ? rmDir : fs.unlinkSync)(path.join(dir, e.name));
  if (fs.existsSync(dir) && fs.readdirSync(dir).length === 0) fs.rmdirSync(dir);
}
const dataDir = () => path.join(work, "data");
const readFixture = () => JSON.parse(fs.readFileSync(path.join(dataDir(), "fixture-area.json"), "utf8"));
const writeFixture = (o: unknown) => fs.writeFileSync(path.join(dataDir(), "fixture-area.json"), JSON.stringify(o));

beforeAll(async () => {
  t = await setupTestDb();
  work = fs.mkdtempSync(path.join(os.tmpdir(), "zchuyot-catalog-"));
  copyDir(FIXTURE, work);
}, 60_000);
afterAll(async () => {
  await t.close();
  rmDir(work);
});

describe("catalog importer", () => {
  it("fixture validates against the zod mirror", () => {
    expect(entitlementFileSchema.safeParse(readFixture()).success).toBe(true);
  });

  it("imports entitlements, rates (agorot), sources, citations, payslip codes and contacts", async () => {
    const r = await importCatalog({ dir: dataDir(), now: new Date("2026-11-18T10:00:00Z") });
    expect(r.errors).toEqual([]);
    expect(r.entitlements).toMatchObject({ created: 2, updated: 0, unchanged: 0 });
    expect(r.rates.created).toBe(3);
    expect(r.sources.created).toBe(1);
    expect(r.citations.created).toBe(4); // 2 entitlement quotes + payslip code + contact
    expect(r.payslipCodes.created).toBe(1);
    expect(r.contacts.created).toBe(1);
    expect(r.files.find((f) => f.file === "_example.json")?.status).toBe("skipped");
    const rows = await t.db.select().from(schema.entitlementRates);
    const byLabel = Object.fromEntries(rows.map((x) => [x.labelHe, x]));
    expect(byLabel["מפגש"].amountAgorot).toBe(12_345);
    expect(byLabel["מפגש"].subcategory).toBe("פסיכולוג");
    expect(byLabel["מפגש"].vat).toBe("excluded");
    expect(byLabel["תקרה שנתית"].amountAgorot).toBeNull(); // not published -> null, never 0
    expect(byLabel["אחוז"].amountAgorot).toBe(7_500); // percent stored as basis points
    const [src] = await t.db.select().from(schema.officialSources);
    expect(src).toMatchObject({ url: "https://shikum.mod.gov.il/fixture", title: "עמוד לדוגמה", textPath: "text/fixture.txt" });
    const ent = (await t.db.select().from(schema.entitlements).where(eq(schema.entitlements.code, "fixture-therapy")))[0];
    expect(ent).toMatchObject({ status: "published", verified: false, priorApprovalRequired: null });
    expect(formatImportReport(r)).toContain("entitlements: +2");
  });

  it("is idempotent", async () => {
    const r = await importCatalog({ dir: dataDir(), now: new Date("2026-11-19T10:00:00Z") });
    expect(r.entitlements).toMatchObject({ created: 0, updated: 0, unchanged: 2, missing: [] });
    expect(r.rates).toMatchObject({ created: 0, closed: 0, corrected: 0, unchanged: 3 });
    expect(r.sources).toEqual({ created: 0, updated: 0 });
    expect(r.citations.created).toBe(0);
    expect(r.payslipCodes).toMatchObject({ created: 0, unchanged: 1 });
    expect(r.contacts).toMatchObject({ created: 0, unchanged: 1 });
    expect(r.reviewQueued).toBe(0);
    expect(await t.db.select().from(schema.entitlementRates)).toHaveLength(3);
  });

  it("creates a new rate version only when the amount changed, closing the previous one", async () => {
    const f = readFixture();
    f.generated_at = "2027-01-05T10:00:00Z";
    f.entitlements[0].rates[0].amount = 130;
    writeFixture(f);
    const r = await importCatalog({ dir: dataDir() });
    expect(r.rates).toMatchObject({ created: 1, closed: 1, unchanged: 2 });
    const rows = (await t.db.select().from(schema.entitlementRates)).filter((x) => x.labelHe === "מפגש").sort((a, b) => (a.validFrom ?? "").localeCompare(b.validFrom ?? ""));
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ amountAgorot: 12_345, validFrom: null, validTo: "2027-01-04" });
    expect(rows[1]).toMatchObject({ amountAgorot: 13_000, validFrom: "2027-01-05", validTo: null });
    // the catalog loader feeds the engine all versions
    const cat = await loadCatalogForEngines();
    expect(cat.find((c) => c.code === "fixture-therapy")?.rates).toHaveLength(4);
    // rerun: nothing more
    expect((await importCatalog({ dir: dataDir() })).rates).toMatchObject({ created: 0, closed: 0 });
  });

  it("an unchanged re-import keeps verified_by / verified_at", async () => {
    await t.db.insert(schema.user).values({ id: "verifier-1", name: "מאמת", email: "verifier-1@test.local" });
    const at = new Date("2026-11-10T08:00:00Z");
    await t.db.update(schema.entitlements).set({ verified: true, verifiedBy: "verifier-1", verifiedAt: at }).where(eq(schema.entitlements.code, "fixture-grant"));
    await importCatalog({ dir: dataDir() });
    const ent = (await t.db.select().from(schema.entitlements).where(eq(schema.entitlements.code, "fixture-grant")))[0];
    expect(ent).toMatchObject({ verified: true, verifiedBy: "verifier-1" });
    expect(ent.verifiedAt?.toISOString()).toBe(at.toISOString());
  });

  it("content change resets verified and queues a review item; explicit valid_from rates are corrected in place", async () => {
    await t.db.update(schema.entitlements).set({ verified: true, verifiedAt: new Date() }).where(eq(schema.entitlements.code, "fixture-grant"));
    const f = readFixture();
    f.entitlements[1].summary_he = "תיאור חדש";
    f.entitlements[1].rates = [{ label_he: "מענק", amount: 500, currency: "ILS", unit: "one_time", vat: "unknown", valid_from: "2026-06-01", citation_id: "c1" }];
    writeFixture(f);
    const r = await importCatalog({ dir: dataDir() });
    expect(r.entitlements.updated).toBe(1);
    expect(r.reviewQueued).toBeGreaterThanOrEqual(1);
    const ent = (await t.db.select().from(schema.entitlements).where(eq(schema.entitlements.code, "fixture-grant")))[0];
    expect(ent.verified).toBe(false);
    expect(ent.verifiedAt).toBeNull();
    expect(ent.verifiedBy).toBeNull();
    expect(ent.summaryHe).toBe("תיאור חדש");
    f.entitlements[1].rates[0].amount = 600;
    writeFixture(f);
    expect((await importCatalog({ dir: dataDir() })).rates.corrected).toBe(1);
    const q = await t.db.select().from(schema.catalogReviewQueue);
    expect(q.some((x) => x.kind === "changed" && x.status === "open")).toBe(true);
  });

  it("reports (once) entitlements that vanished from the files, never archives them", async () => {
    const f = readFixture();
    f.entitlements = [f.entitlements[0]];
    writeFixture(f);
    const r1 = await importCatalog({ dir: dataDir() });
    expect(r1.entitlements.missing).toEqual(["fixture-grant"]);
    const r2 = await importCatalog({ dir: dataDir() });
    expect(r2.entitlements.missing).toEqual(["fixture-grant"]);
    const missing = (await t.db.select().from(schema.catalogReviewQueue)).filter((x) => x.kind === "missing");
    expect(missing).toHaveLength(1);
    expect((await t.db.select().from(schema.entitlements).where(eq(schema.entitlements.code, "fixture-grant")))[0].status).toBe("published");
  });

  it("rejects invalid files without touching the database; bad JSON and duplicate codes are reported", async () => {
    const bad = fs.mkdtempSync(path.join(os.tmpdir(), "zchuyot-catalog-bad-"));
    fs.writeFileSync(path.join(bad, "a.json"), JSON.stringify({ area: "mental", generated_at: "2026-11-18T10:00:00Z", entitlements: [{ code: "Bad Code" }] }));
    fs.writeFileSync(path.join(bad, "b.json"), "{not json");
    const good = readFixture().entitlements[0];
    fs.writeFileSync(path.join(bad, "c.json"), JSON.stringify({ area: "mental", generated_at: "2026-11-18T10:00:00Z", entitlements: [good, good] }));
    fs.writeFileSync(path.join(bad, "d.json"), JSON.stringify({ area: "mental", generated_at: "2026-11-18T10:00:00Z", entitlements: [{ ...good, verified: true }] }));
    const before = await t.db.select().from(schema.entitlements);
    const r = await importCatalog({ dir: bad });
    expect(r.files.every((f) => f.status === "invalid")).toBe(true);
    expect(r.errors.length).toBeGreaterThan(3);
    expect(r.errors.join(" ")).toContain("duplicate code");
    expect(await t.db.select().from(schema.entitlements)).toEqual(before);
    rmDir(bad);
  });

  it("handles missing / empty directories gracefully", async () => {
    expect((await importCatalog({ dir: path.join(work, "nope") })).errors[0]).toContain("Directory not found");
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), "zchuyot-catalog-empty-"));
    const r = await importCatalog({ dir: empty });
    expect(r.errors).toEqual([]);
    expect(formatImportReport(r)).toContain("no catalog files");
    rmDir(empty);
  });
});
