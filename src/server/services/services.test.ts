import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { schema } from "@/db";
import type { TenantContext } from "@/lib/tenant";
import { makeHousehold, seedCatalogFixture, setupTestDb, type TestDb } from "@/test/db";
import * as dal from "@/server/dal";
import { runDailyJobs } from "./jobs";
import { getWhatNeedsMeNow } from "./home";
import { getEligibilityMap } from "./eligibility";
import { confirmLearnedRate, getLearnedRateSuggestions } from "./learned-rate";
import { createPaymentFromPayslipLine, suggestMatchesForPayslip } from "./payslip-matching";
import { createExpenseWithExpectation } from "./expenses";
import { seedDemoHousehold } from "./demo-seed";
import { materializeSystemTasks } from "./system-tasks";
import { applyClaimTransition } from "@/server/dal/claims";
import { eq } from "drizzle-orm";
import { claimTaskKey } from "@/lib/engines";
import { registerNotificationDelivery } from "./notifications";

let t: TestDb;
let ctx: TenantContext;
let cat: Awaited<ReturnType<typeof seedCatalogFixture>>;
let provider: string;
let member: string;
const NOW = new Date("2026-11-23T08:00:00Z");

beforeAll(async () => {
  t = await setupTestDb();
  ctx = await makeHousehold(t.db);
  cat = await seedCatalogFixture(t.db);
  await dal.upsertEligibilityProfile(ctx, { disabilityPercent: 40, injuryTypes: ["ptsd"], benefitTypes: ["tagmul"] });
  member = (await dal.createFamilyMember(ctx, { name: "דני", relation: "self" })).id;
  provider = (await dal.createProvider(ctx, { name: "מטפלת לדוגמה", kind: "therapist", entitlementId: cat.therapy.id })).id;
}, 60_000);
afterAll(async () => {
  await t.close();
});

describe("daily jobs", () => {
  it("creates notifications + system tasks once (idempotent), respects muted kinds, isolates households", async () => {
    await createExpenseWithExpectation(ctx, { familyMemberId: member, providerId: provider, entitlementId: cat.therapy.id, serviceDate: "2026-10-12", units: 2, amountPaidAgorot: 80_000, receiptNumber: "J-1" });
    const delivered: number[] = [];
    registerNotificationDelivery((c) => void delivered.push(c.length));
    const first = await runDailyJobs(NOW);
    expect(first.errors).toEqual([]);
    expect(first.households).toBe(1);
    expect(first.notificationsCreated).toBeGreaterThanOrEqual(1);
    expect(first.tasksCreated).toBeGreaterThanOrEqual(1);
    const notes = await dal.listNotifications(ctx);
    const sub = notes.find((n) => n.kind === "monthly_submission")!;
    expect(sub.body).toContain("סלי ההגשה של החודש מוכנים");
    expect(sub.title + sub.body).not.toContain("!");
    expect(sub.dedupeKey).toBe("monthly_submission:2026-11");
    expect(delivered.length).toBe(1);

    const second = await runDailyJobs(NOW);
    expect(second.notificationsCreated).toBe(0);
    expect(second.tasksCreated).toBe(0);
    expect(await dal.listNotifications(ctx)).toHaveLength(notes.length);
    const tasks = await dal.listTasks(ctx, { status: "open" });
    expect(tasks.filter((x) => x.source === "system")).toHaveLength(first.tasksCreated);

    // a muted kind creates no notification in a fresh month
    await dal.upsertNotificationPrefs(ctx, { mutedKinds: ["monthly_submission"] });
    const dec = await runDailyJobs(new Date("2026-12-24T08:00:00Z"));
    expect((await dal.listNotifications(ctx)).some((n) => n.dedupeKey === "monthly_submission:2026-12")).toBe(false);
    expect(dec.errors).toEqual([]);
    await dal.upsertNotificationPrefs(ctx, { mutedKinds: [] });
  });

  it("what-needs-me-now surfaces the submission basket first and links to a screen", async () => {
    const actions = await getWhatNeedsMeNow(ctx, NOW);
    expect(actions.length).toBeGreaterThan(0);
    expect(actions.some((a) => a.kind === "monthly_submission" && a.link === "/submissions")).toBe(true);
    expect(actions.length).toBeLessThanOrEqual(7);
  });

  it("materializeSystemTasks only turns task-worthy kinds into tasks, idempotently", async () => {
    const c = [
      { kind: "rate_update" as const, dedupeKey: "r1", titleHe: "x", bodyHe: "y", link: "/rights", dueOn: null, priority: "normal" as const },
      { kind: "approval_expiring" as const, dedupeKey: "a1", titleHe: "x", bodyHe: "y", link: "/providers", dueOn: "2026-12-01", priority: "high" as const },
    ];
    expect(await materializeSystemTasks(ctx, c)).toBe(1);
    expect(await materializeSystemTasks(ctx, c)).toBe(0);
  });
});

describe("eligibility map", () => {
  it("classifies catalog entitlements from the profile with Hebrew reasons", async () => {
    const map = await getEligibilityMap(ctx, NOW);
    const by = Object.fromEntries(map.map((m) => [m.entitlement.code, m.result]));
    expect(by["test-therapy"].status).toBe("in_use"); // expenses exist against it
    expect(by["test-grant-june"].status).toBe("likely_eligible");
    expect(by["test-camp"].status).toBe("not_eligible"); // needs a child aged 3-14
    expect(by["test-camp"].reasonsHe[0]).toContain("ילדים");
    await dal.createFamilyMember(ctx, { name: "ילד", relation: "child", birthDate: "2018-01-01" });
    const again = await getEligibilityMap(ctx, NOW);
    expect(again.find((m) => m.entitlement.code === "test-camp")?.result.status).toBe("likely_eligible");
    await dal.setHouseholdEntitlement(ctx, cat.camp.id, { state: "dismissed" });
    expect((await getEligibilityMap(ctx, NOW)).find((m) => m.entitlement.code === "test-camp")?.result.status).toBe("not_eligible");
  });
});

describe("payslip matching", () => {
  it("suggests claim and grant matches for payslip lines and creates a payment from a line", async () => {
    const [claim] = await dal.createMonthlyBaskets(ctx, { month: "2026-10", now: new Date("2026-10-20T10:00:00Z") });
    await dal.transitionClaim(ctx, claim.id, "ready", { at: new Date("2026-10-21T10:00:00Z") });
    await dal.transitionClaim(ctx, claim.id, "submitted", { at: new Date("2026-10-22T10:00:00Z") });
    const expected = (await dal.getClaim(ctx, claim.id))!.claim.expectedAgorot!;
    expect(expected).toBe(60_000);
    const { payslip, lines } = await dal.savePayslip(ctx, {
      month: "2026-11-01",
      lines: [{ code: "008", label: "החזר הוצאות", currentAgorot: expected }],
    });
    const s = await suggestMatchesForPayslip(ctx, payslip.id);
    const forClaim = s.find((x) => x.itemId === lines[0].id && x.kind === "exact_claim")!;
    expect(forClaim.targets[0]).toMatchObject({ type: "claim", id: claim.id });
    expect(forClaim.confidence).toBeGreaterThan(0.9);
    const june = await dal.savePayslip(ctx, { month: "2026-06-01", lines: [{ code: "777", label: "מענק", currentAgorot: 123_400 }] });
    const forGrant = (await suggestMatchesForPayslip(ctx, june.payslip.id)).find((x) => x.kind === "grant_code");
    expect(forGrant?.targets[0]).toMatchObject({ type: "grant", entitlementCode: "test-grant-june" });

    const p = await createPaymentFromPayslipLine(ctx, lines[0].id, [{ claimId: claim.id, amountAgorot: expected }], NOW);
    expect(p).toMatchObject({ receivedOn: "2026-11-30", payslipMonth: "2026-11-01", source: "payslip" });
    expect((await dal.getClaim(ctx, claim.id))!.claim.status).toBe("paid");
    expect((await dal.getPayslipLine(ctx, lines[0].id))!.matched).toBe(true);
    // matched lines are no longer suggested
    expect((await suggestMatchesForPayslip(ctx, payslip.id)).some((x) => x.itemId === lines[0].id)).toBe(false);
  });
});

describe("learned rate", () => {
  it("suggests after two consistent payments and confirming recomputes expected refunds", async () => {
    // two later paid claims at 40000 per session (catalog says 30000); the latest consistent run counts
    for (const [i, month] of ["2026-12", "2027-01"].entries()) {
      const e = await createExpenseWithExpectation(ctx, { familyMemberId: member, providerId: provider, entitlementId: cat.therapy.id, serviceDate: `${month}-10`, units: 2, amountPaidAgorot: 120_000, receiptNumber: `LR-${i}` });
      const c = await dal.createClaimFromExpenses(ctx, [e.id], { now: new Date(`${month}-15T10:00:00Z`) });
      for (const to of ["ready", "submitted"] as const) await dal.transitionClaim(ctx, c.id, to, { at: new Date(`${month}-16T10:00:00Z`) });
      const p = await dal.createPayment(ctx, { receivedOn: `${month}-28`, amountAgorot: 80_000, source: "bank_transfer" });
      await dal.allocatePayment(ctx, p.id, [{ claimId: c.id, amountAgorot: 80_000 }]);
    }
    const sug = await getLearnedRateSuggestions(ctx, NOW);
    expect(sug).toHaveLength(1);
    expect(sug[0].suggestion.suggestedRateAgorot).toBe(40_000);
    expect(sug[0].suggestion.messageHe).toContain("לעדכן את הצפי");
    await confirmLearnedRate(ctx, provider, 40_000, NOW);
    expect(await getLearnedRateSuggestions(ctx, NOW)).toHaveLength(0);
    const p = (await dal.getProvider(ctx, provider))!;
    expect(p.learnedRateAgorot).toBe(40_000);
  });
});

describe("demo household seed", () => {
  it("covers every claim status and is idempotent", async () => {
    const demo = await makeHousehold(t.db, "owner", "דמו");
    const r1 = await seedDemoHousehold(demo, NOW);
    expect(r1.seeded).toBe(true);
    const claims = await dal.listClaims(demo, { limit: 100 });
    expect(new Set(claims.map((c) => c.status))).toEqual(new Set(["draft", "ready", "submitted", "in_review", "needs_completion", "approved", "partially_paid", "paid", "closed", "rejected", "appealed"]));
    expect((await dal.listExpenses(demo, { limit: 100 })).length).toBe(25);
    const pays = await dal.listPayments(demo);
    expect(pays.some((p) => p.unallocatedAgorot === 0 && p.amountAgorot > 0)).toBe(true);
    const r2 = await seedDemoHousehold(demo, NOW);
    expect(r2.seeded).toBe(false);
    expect((await dal.listClaims(demo, { limit: 100 })).length).toBe(claims.length);
    expect(schema.providers).toBeDefined();
  }, 60_000);
});

describe("automatic claim tasks: one task per (claim, reason)", () => {
  const D = new Date("2026-11-20T08:00:00Z");
  let h: TenantContext;
  let unpaid: string;
  let completion: string;
  let partial: string;
  const claimTasks = async (claimId: string) => (await dal.listTasks(h, { relatedType: "claim", relatedId: claimId, limit: 100 })).filter((x) => x.source === "system");

  beforeAll(async () => {
    h = await makeHousehold(t.db, "owner", "משק בית משימות");
    const mk = async (label: string) => (await dal.createClaim(h, { periodLabel: label }, new Date("2026-06-01T08:00:00Z"))).id;
    [unpaid, completion, partial] = [await mk("2026-04"), await mk("2026-06"), await mk("2026-01")];
    await t.db.update(schema.claims).set({ status: "submitted", submittedAt: new Date("2026-04-08T08:00:00Z"), statusChangedAt: new Date("2026-04-08T08:00:00Z"), modReferenceNumber: "85803976" }).where(eq(schema.claims.id, unpaid));
    // transition-created tasks (the other mechanism)
    await t.db.transaction((tx) => applyClaimTransition(tx, h, completion, "needs_completion", { at: new Date("2026-11-10T08:00:00Z"), note: "חסר אישור" }, true));
    await t.db.transaction((tx) => applyClaimTransition(tx, h, partial, "partially_paid", { at: new Date("2026-09-01T08:00:00Z") }, true));
  });

  it("running the daily job repeatedly, after transitions already made tasks, never duplicates; every task links to its claim", async () => {
    await runDailyJobs(D, { householdIds: [h.householdId] });
    const afterFirst = (await dal.listTasks(h, { status: ["open", "snoozed"], limit: 100 })).filter((x) => x.source === "system");
    await runDailyJobs(D, { householdIds: [h.householdId] });
    await runDailyJobs(new Date("2026-11-21T08:00:00Z"), { householdIds: [h.householdId] });
    const after = (await dal.listTasks(h, { status: ["open", "snoozed"], limit: 100 })).filter((x) => x.source === "system");
    expect(after.map((x) => x.id).sort()).toEqual(afterFirst.map((x) => x.id).sort());
    for (const id of [unpaid, completion, partial]) {
      const ts = await claimTasks(id);
      expect(ts).toHaveLength(1);
      expect(ts[0]).toMatchObject({ relatedType: "claim", relatedId: id, status: "open" });
    }
    expect((await claimTasks(unpaid))[0].systemKey).toBe(claimTaskKey(unpaid, "unpaid"));
    // the transition task keeps its wording; the rule only backfills
    const c = (await claimTasks(completion))[0];
    expect(c.title).toBe("לבצע את ההשלמה שהאגף ביקש");
    expect(c.description).toContain("חסר אישור");
    // no relative time baked into stored text
    expect((await claimTasks(unpaid))[0].description).toContain("הוגשה ב־08.04.2026");
    for (const x of after) expect(`${x.title} ${x.description ?? ""}`).not.toMatch(/(לפני|בעוד) \d+ (יום|ימים)/);
  });

  it("notifications about a claim link to it", async () => {
    const notes = (await dal.listNotifications(h)).filter((n) => n.kind === "claim_unpaid_45d" || n.kind === "completion_untouched");
    expect(notes.length).toBeGreaterThan(0);
    for (const n of notes) expect(n.link).toMatch(/^\/claims\//);
  });

  it("home shows one card per claim and reason", async () => {
    const actions = await getWhatNeedsMeNow(h, D, 20);
    expect(actions.filter((a) => a.link === `/claims/${unpaid}`)).toHaveLength(1);
    expect(actions.filter((a) => a.link === `/claims/${completion}`)).toHaveLength(1);
  });

  it("an expiring approval shows once on home (card and upcoming date) and its task links to the provider", async () => {
    const prov = (await dal.createProvider(h, { name: "ספק אישור", kind: "therapist", entitlementId: cat.therapy.id })).id;
    const fm = (await dal.createFamilyMember(h, { name: "אורי", relation: "self" })).id;
    await dal.createApproval(h, { entitlementId: cat.therapy.id, providerId: prov, familyMemberId: fm, approvalNumber: "AP-1", issuedAt: "2026-01-01", validUntil: "2026-12-08", quotaUnits: null });
    await runDailyJobs(D, { householdIds: [h.householdId] });
    await runDailyJobs(D, { householdIds: [h.householdId] });
    const tasks = (await dal.listTasks(h, { limit: 100 })).filter((x) => x.title === "אישור עומד לפוג");
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({ relatedType: "provider", relatedId: prov });
    const actions = await getWhatNeedsMeNow(h, D, 30);
    const same = actions.filter((a) => a.titleHe === "אישור עומד לפוג");
    expect(same).toHaveLength(1);
    expect(same[0].link).toBe(`/providers/${prov}`);
    // the home page's upcoming-dates list keys cards and tasks the same way
    expect(new Set([same[0].key, tasks[0].systemKey]).size).toBe(1);
  });

  it("a completed automatic task is reopened by a new transition, not duplicated", async () => {
    const [task] = await claimTasks(completion);
    await dal.completeTask(h, task.id);
    await runDailyJobs(D, { householdIds: [h.householdId] });
    expect((await claimTasks(completion)).filter((x) => x.status === "open")).toHaveLength(0);
    await t.db.transaction((tx) => applyClaimTransition(tx, h, completion, "submitted", { at: new Date("2026-11-21T08:00:00Z") }, true));
    await t.db.transaction((tx) => applyClaimTransition(tx, h, completion, "needs_completion", { at: new Date("2026-11-22T08:00:00Z") }, true));
    const ts = await claimTasks(completion);
    expect(ts).toHaveLength(1);
    expect(ts[0].status).toBe("open");
  });

  it("dedupeSystemTasks merges legacy duplicates, backfills the link, keeps manual tasks, is idempotent", async () => {
    const hh = await makeHousehold(t.db, "owner", "משק בית ישן");
    const claim = (await dal.createClaim(hh, { periodLabel: "2026-02" })).id;
    const manual = await dal.createTask(hh, { title: "משימה ידנית" });
    await t.db.insert(schema.tasks).values([
      { householdId: hh.householdId, title: "יתרה בבקשה ששולמה חלקית", description: "שולמה חלקית לפני 80 ימים", source: "system", systemKey: `notif:claim_balance_30d:${claim}:2026-08-01`, relatedType: "claim_balance_30d", priority: "normal", createdAt: new Date("2026-06-01T00:00:00Z") },
      { householdId: hh.householdId, title: "לברר את היתרה בבקשה ששולמה חלקית", source: "system", systemKey: `claim:${claim}:balance:2026-11-18`, relatedType: "claim", relatedId: claim, priority: "normal", createdAt: new Date("2026-11-18T00:00:00Z") },
    ]);
    expect(await dal.dedupeSystemTasks(hh)).toEqual({ removed: 1, updated: 1 });
    const all = await dal.listTasks(hh, { limit: 100 });
    const sys = all.filter((x) => x.source === "system");
    expect(sys).toHaveLength(1);
    expect(sys[0]).toMatchObject({ systemKey: claimTaskKey(claim, "balance"), relatedType: "claim", relatedId: claim, title: "לברר את היתרה בבקשה ששולמה חלקית" });
    expect(sys[0].description).toBeNull();
    expect(all.find((x) => x.id === manual.id)?.source).toBe("manual");
    expect(await dal.dedupeSystemTasks(hh)).toEqual({ removed: 0, updated: 0 });
  });
});
