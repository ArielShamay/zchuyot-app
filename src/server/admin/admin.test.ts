import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { schema } from "@/db";
import { setupTestDb, type TestDb } from "@/test/db";
import { appendAdminAudit, importLegacyAdminAudit, readAdminAudit } from "./audit";
import { addRateVersion, closeRateVersion, listAdminEntitlements, markVerified, setEntitlementStatus, updateEntitlementContent } from "./catalog-admin";
import { listReviewItems, resolveReview } from "./sources";
import { buildCheckArgs, CHECK_LISTS, enqueueChangedPages, getSourceCheckStatus, SOURCE_CHECK_LOCAL_ONLY, startSourceCheck } from "./source-check";

let t: TestDb;
let work: string;
const admin = { userId: "admin-1", platformRole: "admin" };
const editor = { userId: "ed-1", platformRole: "content_editor" };
const plain = { userId: "u-1", platformRole: "user" };
const SNAP = "תעריף פסיכולוג | 1,707.18 ש״ח למפגש\nתעריף מעודכן: 1,800 ש״ח למפגש";
let sourceId: string;

beforeAll(async () => {
  t = await setupTestDb();
  work = fs.mkdtempSync(path.join(os.tmpdir(), "zchuyot-admin-"));
  fs.mkdirSync(path.join(work, "sources", "text"), { recursive: true });
  fs.writeFileSync(path.join(work, "sources", "text", "s1.txt"), SNAP, "utf8");
  process.env.ZCHUYOT_SOURCES_DIR = path.join(work, "sources");
  process.env.ZCHUYOT_ADMIN_DATA_DIR = path.join(work, "data");
  await t.db.insert(schema.user).values([
    { id: "admin-1", name: "מנהל", email: "admin-1@test.local" },
    { id: "ed-1", name: "עורך", email: "ed-1@test.local" },
  ]);
  const [src] = await t.db
    .insert(schema.officialSources)
    .values({ url: "https://shikum.mod.gov.il/x", title: "עמוד", type: "html", textPath: "text/s1.txt", contentSha256: "a".repeat(64), fetchedAt: new Date() })
    .returning();
  sourceId = src.id;
  await t.db.insert(schema.entitlements).values({ code: "test-ent", nameHe: "זכות בדיקה", area: "mental", paymentModel: "claim_refund", status: "draft", verified: true });
}, 60_000);

afterAll(async () => {
  delete process.env.ZCHUYOT_SOURCES_DIR;
  delete process.env.ZCHUYOT_ADMIN_DATA_DIR;
  await t.close();
  fs.rmSync(work, { recursive: true, force: true });
});

const rate = (over: Record<string, unknown> = {}) => ({
  labelHe: "פסיכולוג",
  amount: 1707.18,
  unit: "per_session",
  vat: "unknown",
  subcategory: null,
  validFrom: "2026-01-01",
  sourceId,
  quote: "פסיכולוג | 1,707.18 ש״ח למפגש",
  ...over,
});

describe("platform role checks", () => {
  it("rejects plain users on every write", async () => {
    await expect(listAdminEntitlements(plain)).rejects.toMatchObject({ code: "forbidden" });
    await expect(updateEntitlementContent(plain, "test-ent", {})).rejects.toMatchObject({ code: "forbidden" });
    await expect(addRateVersion(plain, "test-ent", rate())).rejects.toMatchObject({ code: "forbidden" });
    await expect(markVerified(plain, "test-ent", true)).rejects.toMatchObject({ code: "forbidden" });
    await expect(setEntitlementStatus(plain, "test-ent", "published")).rejects.toMatchObject({ code: "forbidden" });
    await expect(resolveReview(plain, "00000000-0000-0000-0000-000000000000")).rejects.toMatchObject({ code: "forbidden" });
    await expect(startSourceCheck(plain)).rejects.toMatchObject({ code: "forbidden" });
  });
});

describe("rates with official citations", () => {
  it("rejects a quote that is not in the snapshot", async () => {
    await expect(addRateVersion(editor, "test-ent", rate({ quote: "פסיכולוג | 2,000 ש״ח למפגש", amount: 2000 }))).rejects.toMatchObject({ code: "invalid" });
  });
  it("rejects an amount that is not inside the quote", async () => {
    await expect(addRateVersion(editor, "test-ent", rate({ amount: 1500 }))).rejects.toMatchObject({ code: "invalid" });
  });
  it("adds a version with citation, links it, resets verified and audits", async () => {
    const r = await addRateVersion(editor, "test-ent", rate());
    expect(r.rate.amountAgorot).toBe(170_718);
    expect(r.rate.createdBy).toBe("admin:ed-1");
    expect(r.closed).toBeNull();
    const [e] = await t.db.select().from(schema.entitlements).where(eq(schema.entitlements.code, "test-ent"));
    expect(e.verified).toBe(false);
    const cits = await t.db.select().from(schema.entitlementCitations).where(eq(schema.entitlementCitations.entitlementId, e.id));
    expect(cits).toHaveLength(1);
    expect(await readAdminAudit({ entityId: "test-ent", action: "rate.add" })).toHaveLength(1);
  });
  it("closes the previous open version when a newer one is added (same citation row reused)", async () => {
    const r = await addRateVersion(editor, "test-ent", rate({ amount: 1800, validFrom: "2026-06-01", quote: "תעריף מעודכן: 1,800 ש״ח למפגש" }));
    expect(r.closed?.validTo).toBe("2026-05-31");
    const rows = await t.db.select().from(schema.entitlementRates);
    expect(rows.filter((x) => x.validTo === null)).toHaveLength(1);
  });
  it("rejects duplicate valid_from and overlapping start dates", async () => {
    await expect(addRateVersion(editor, "test-ent", rate({ amount: 1800, validFrom: "2026-06-01", quote: "תעריף מעודכן: 1,800 ש״ח למפגש" }))).rejects.toMatchObject({ code: "conflict" });
    await expect(addRateVersion(editor, "test-ent", rate({ amount: 1800, validFrom: "2026-03-01", quote: "תעריף מעודכן: 1,800 ש״ח למפגש" }))).rejects.toMatchObject({ code: "conflict" });
  });
  it("closes a version manually and refuses to close it twice", async () => {
    const [open] = (await t.db.select().from(schema.entitlementRates)).filter((x) => x.validTo === null);
    await expect(closeRateVersion(editor, "test-ent", open.id, "2026-05-01")).rejects.toMatchObject({ code: "invalid" });
    const closed = await closeRateVersion(editor, "test-ent", open.id, "2026-12-31");
    expect(closed.validTo).toBe("2026-12-31");
    await expect(closeRateVersion(editor, "test-ent", open.id, "2027-01-31")).rejects.toMatchObject({ code: "conflict" });
  });
});

describe("content edit, verify, publish", () => {
  const patch = (over: Record<string, unknown> = {}) => ({
    nameHe: "זכות בדיקה",
    summaryHe: "תקציר חדש",
    eligibilityHe: "",
    eligibilityRules: { min_disability_percent: 20, injury_types: ["mental"] },
    requiredDocumentsHe: ["אישור"],
    howToApplyHe: "",
    submissionChannel: "personal_area",
    deadlineHe: null,
    deadlineRule: null,
    paysInMonth: null,
    payslipCode: null,
    priorApprovalRequired: null,
    notesHe: null,
    ...over,
  });

  it("validates eligibility rules strictly", async () => {
    await expect(updateEntitlementContent(admin, "test-ent", patch({ eligibilityRules: { made_up: 1 } }))).rejects.toMatchObject({ code: "invalid" });
    await expect(updateEntitlementContent(admin, "test-ent", patch({ eligibilityRules: { min_disability_percent: 400 } }))).rejects.toMatchObject({ code: "invalid" });
  });
  it("saves, reports changed fields and audits before/after", async () => {
    const r = await updateEntitlementContent(admin, "test-ent", patch());
    expect(r.changed).toEqual(expect.arrayContaining(["summaryHe", "eligibilityRules", "requiredDocumentsHe", "submissionChannel"]));
    const a = (await readAdminAudit({ entityId: "test-ent", action: "entitlement.update" }))[0];
    expect(a.actorUserId).toBe("admin-1");
    expect((a.after as Record<string, unknown>).summaryHe).toBe("תקציר חדש");
    const again = await updateEntitlementContent(admin, "test-ent", patch());
    expect(again.changed).toEqual([]);
  });
  it("marks verified (who/when audited) and an edit resets it", async () => {
    await markVerified(editor, "test-ent", true);
    let [e] = await t.db.select().from(schema.entitlements).where(eq(schema.entitlements.code, "test-ent"));
    expect(e.verified).toBe(true);
    expect(e.verifiedBy).toBe("ed-1");
    expect(e.verifiedAt).toBeInstanceOf(Date);
    const v = (await readAdminAudit({ entityId: "test-ent", action: "entitlement.verify" }))[0];
    expect(v.actorUserId).toBe("ed-1");
    expect(v.actorRole).toBe("content_editor");
    await updateEntitlementContent(admin, "test-ent", patch({ summaryHe: "שוב שונה" }));
    [e] = await t.db.select().from(schema.entitlements).where(eq(schema.entitlements.code, "test-ent"));
    expect(e.verified).toBe(false);
    expect(e.verifiedBy).toBeNull();
    expect(e.verifiedAt).toBeNull();
  });
  it("refuses to verify an entitlement without citations", async () => {
    await t.db.insert(schema.entitlements).values({ code: "no-cit", nameHe: "בלי ציטוט", area: "mental", paymentModel: "claim_refund" });
    await expect(markVerified(admin, "no-cit", true)).rejects.toMatchObject({ code: "invalid" });
  });
  it("publishes and archives", async () => {
    expect((await setEntitlementStatus(admin, "test-ent", "published")).status).toBe("published");
    expect((await setEntitlementStatus(admin, "test-ent", "archived")).status).toBe("archived");
  });
  it("filters the admin list", async () => {
    expect((await listAdminEntitlements(editor, { q: "בלי ציטוט" })).map((e) => e.code)).toEqual(["no-cit"]);
    expect((await listAdminEntitlements(editor, { hasAmounts: "yes" })).map((e) => e.code)).toEqual(["test-ent"]);
    expect((await listAdminEntitlements(editor, { status: "archived", verified: "no" })).map((e) => e.code)).toEqual(["test-ent"]);
  });
});

describe("source check", () => {
  it("only ever builds the exact closed-list --check invocation", () => {
    expect([...CHECK_LISTS]).toEqual(["targeted-urls.txt", "targeted-urls-supplement.txt"]);
    for (const l of CHECK_LISTS) {
      expect(buildCheckArgs(l)).toEqual(["src/crawl.mjs", "--targeted-list", l, "--override-robots-for-list", "--check"]);
    }
  });

  it("enqueues one open 'changed' item per changed page, without duplicates", async () => {
    const changes = [{ url: "https://shikum.mod.gov.il/x", changed_at: "2026-11-18T10:00:00Z", previous_sha256: "a", new_sha256: "b" }];
    expect(await enqueueChangedPages(changes, "run-1")).toBe(1);
    expect(await enqueueChangedPages(changes, "run-2")).toBe(0);
    const items = await listReviewItems(editor, "open");
    const mine = items.filter((i) => i.details.detectedBy === "source-check");
    expect(mine).toHaveLength(1);
    expect(mine[0].sourceUrl).toBe("https://shikum.mod.gov.il/x");
    await resolveReview(editor, mine[0].id);
    expect((await listReviewItems(editor, "open")).filter((i) => i.details.detectedBy === "source-check")).toHaveLength(0);
  });

  it("runs the lists sequentially with a fake crawler, locks, logs and reads changes.json", async () => {
    const tools = path.join(work, "tools");
    fs.mkdirSync(tools, { recursive: true });
    for (const l of CHECK_LISTS) fs.writeFileSync(path.join(tools, l), "# list\n", "utf8");
    const logPath = path.join(work, "calls.txt");
    fs.writeFileSync(path.join(tools, "fake-crawl.mjs"), `import fs from 'node:fs'; fs.appendFileSync(${JSON.stringify(logPath)}, process.argv.slice(2).join(' ') + '\\n'); console.log('[1/2] https://x'); await new Promise(r => setTimeout(r, 150));`, "utf8");
    fs.writeFileSync(
      path.join(work, "sources", "changes.json"),
      JSON.stringify([{ url: "https://shikum.mod.gov.il/changed-page", changed_at: new Date(Date.now() + 60_000).toISOString(), previous_sha256: "1", new_sha256: "2" }]),
    );
    const argsFor = (l: string) => ["fake-crawl.mjs", l];
    const first = startSourceCheck(editor, { toolsDir: tools, argsFor, await: true });
    // second start while the first is running is refused by the lock
    await new Promise((r) => setTimeout(r, 50));
    await expect(startSourceCheck(editor, { toolsDir: tools, argsFor })).rejects.toMatchObject({ code: "conflict" });
    const done = await first;
    expect(done.state).toBe("done");
    expect(done.exitCodes).toEqual({ "targeted-urls.txt": 0, "targeted-urls-supplement.txt": 0 });
    expect(done.changedUrls).toEqual(["https://shikum.mod.gov.il/changed-page"]);
    expect(done.enqueued).toBe(1);
    expect(fs.readFileSync(logPath, "utf8").trim().split("\n")).toEqual(["targeted-urls.txt", "targeted-urls-supplement.txt"]);
    expect(fs.existsSync(path.join(work, "data", done.logFile!))).toBe(true);
    expect(fs.existsSync(path.join(work, "data", "source-check.lock"))).toBe(false);
    expect(getSourceCheckStatus().state).toBe("done");
  });

  it("refuses to run when a list file is missing", async () => {
    await expect(startSourceCheck(editor, { toolsDir: path.join(work, "nowhere") })).rejects.toMatchObject({ code: "invalid" });
  });

  it("answers calmly on Vercel instead of spawning the crawler", async () => {
    vi.stubEnv("VERCEL", "1");
    try {
      await expect(startSourceCheck(editor)).rejects.toMatchObject({ code: "invalid", messageHe: SOURCE_CHECK_LOCAL_ONLY });
      expect(fs.existsSync(path.join(work, "data", "source-check.lock"))).toBe(false);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("platform audit in the database", () => {
  it("round-trips entries newest first and filters", async () => {
    await appendAdminAudit({ actorUserId: "admin-1", action: "x.one", entityType: "thing", entityId: "t1", after: { a: 1 } });
    await appendAdminAudit({ actorUserId: "admin-1", action: "x.two", entityType: "thing", entityId: "t1", before: { a: 1 }, after: { a: 2 } });
    const all = await readAdminAudit({ entityType: "thing", entityId: "t1" });
    expect(all.map((e) => e.action)).toEqual(["x.two", "x.one"]);
    expect(all[0].before).toEqual({ a: 1 });
    expect(await readAdminAudit({ entityType: "thing", action: "x.one", limit: 5 })).toHaveLength(1);
  });

  it("imports the legacy JSONL once, skips junk lines and back-fills verified_by", async () => {
    await t.db.insert(schema.entitlements).values({ code: "legacy-ent", nameHe: "ישן", area: "mental", paymentModel: "claim_refund", verified: true });
    const dir = path.join(work, "data");
    fs.mkdirSync(dir, { recursive: true });
    const lines = [
      JSON.stringify({ at: "2026-11-01T10:00:00.000Z", actorUserId: "ed-1", action: "entitlement.verify", entityType: "entitlement", entityId: "legacy-ent", after: { verified: true } }),
      "not json",
      JSON.stringify({ at: "2026-11-02T10:00:00.000Z", actorUserId: "admin-1", action: "user.role", entityType: "user", entityId: "u9" }),
    ];
    fs.writeFileSync(path.join(dir, "admin-audit.jsonl"), lines.join(String.fromCharCode(10)) + String.fromCharCode(10), "utf8");
    expect(await importLegacyAdminAudit()).toEqual({ imported: 2, backfilled: 1 });
    expect(fs.existsSync(path.join(dir, "admin-audit.jsonl"))).toBe(false);
    expect(await importLegacyAdminAudit()).toEqual({ imported: 0, backfilled: 0 });
    const [e] = await t.db.select().from(schema.entitlements).where(eq(schema.entitlements.code, "legacy-ent"));
    expect(e.verifiedBy).toBe("ed-1");
    expect(e.verifiedAt?.toISOString()).toBe("2026-11-01T10:00:00.000Z");
    const got = await readAdminAudit({ entityType: "entitlement", entityId: "legacy-ent" });
    expect(got[0].at).toBe("2026-11-01T10:00:00.000Z");
  });
});
