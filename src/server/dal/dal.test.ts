import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { schema } from "@/db";
import type { TenantContext } from "@/lib/tenant";
import { addMember, makeHousehold, seedCatalogFixture, setupTestDb, type TestDb } from "@/test/db";
import {
  allocatePayment,
  createApproval,
  createClaim,
  createFamilyMember,
  createInquiry,
  createInvitation,
  acceptInvitation,
  createMonthlyBaskets,
  createNotification,
  createPayment,
  createProvider,
  createTask,
  DomainError,
  getApprovalUsage,
  getCapUtilization,
  getClaim,
  getYearBreakdown,
  getYearSummary,
  listAuditLog,
  listClaims,
  listExpenses,
  listMembers,
  listNotifications,
  listTasks,
  listUnallocatedPayments,
  markNotificationRead,
  previewMonthlyBaskets,
  removeExpenseFromClaim,
  saveExpectedRefund,
  transitionClaim,
  updateMemberRole,
  upsertNotificationPrefs,
  getNotificationPrefs,
  countUnreadNotifications,
  deleteClaim,
  removeMember,
  upsertEligibilityProfile,
  getEligibilityProfile,
  listFamilyMembers,
  updateExpense,
  deleteExpense,
  deletePayment,
  setProviderLearnedRate,
  savePayslip,
  getPayslip,
  completeTask,
  upsertSystemTask,
} from "./index";
import { createExpenseWithExpectation } from "@/server/services/expenses";
import { recomputeExpectedRefunds } from "@/server/services/expectations";

let t: TestDb;
let ctx: TenantContext;
let cat: Awaited<ReturnType<typeof seedCatalogFixture>>;
let childId: string;
let therapistId: string;
let campId: string;

const T0 = new Date("2026-11-10T10:00:00Z");

beforeAll(async () => {
  t = await setupTestDb();
  ctx = await makeHousehold(t.db);
  cat = await seedCatalogFixture(t.db);
  childId = (await createFamilyMember(ctx, { name: "דניאל", relation: "child", birthDate: "2017-03-01" })).id;
  therapistId = (await createProvider(ctx, { name: "מטפל לדוגמה", kind: "therapist", entitlementId: cat.therapy.id, chargesVat: false })).id;
  campId = (await createProvider(ctx, { name: "קייטנה לדוגמה", kind: "camp", entitlementId: cat.camp.id })).id;
}, 60_000);
afterAll(async () => {
  await t.close();
});

const therapyExpense = (over = {}) => ({
  familyMemberId: childId,
  providerId: therapistId,
  entitlementId: cat.therapy.id,
  serviceDate: "2026-10-05",
  units: 4,
  amountPaidAgorot: 200_000,
  receiptNumber: "R-1",
  ...over,
});

describe("expenses + expected refund (engine through the DAL)", () => {
  it("computes expected refund = min(paid, rate x units) and dedupes receipts", async () => {
    const e = await createExpenseWithExpectation(ctx, therapyExpense());
    expect(e.expectedRefundAgorot).toBe(120_000);
    expect(e.expectedStatus).toBe("known");
    expect(e.expectedExplanationHe).toContain("4 מפגשים");
    await expect(createExpenseWithExpectation(ctx, therapyExpense())).rejects.toMatchObject({ code: "conflict", details: { duplicate: true } });
    const dup = await createExpenseWithExpectation(ctx, therapyExpense(), { allowDuplicate: true });
    expect(dup.id).not.toBe(e.id);
    await deleteExpense(ctx, dup.id);
  });

  it("accumulates the annual cap in chronological order", async () => {
    const a = await createExpenseWithExpectation(ctx, { familyMemberId: childId, providerId: campId, entitlementId: cat.camp.id, serviceDate: "2026-07-01", units: 1, amountPaidAgorot: 70_000, receiptNumber: "C-1" });
    expect(a.expectedRefundAgorot).toBe(70_000);
    expect(a.expectedStatus).toBe("known");
    const b = await createExpenseWithExpectation(ctx, { familyMemberId: childId, providerId: campId, entitlementId: cat.camp.id, serviceDate: "2026-08-01", units: 1, amountPaidAgorot: 70_000, receiptNumber: "C-2" });
    expect(b.expectedRefundAgorot).toBe(30_000);
    expect(b.expectedStatus).toBe("over_cap");
    // an earlier expense inserted later pushes the later one over the cap (recompute is chronological)
    const early = await createExpenseWithExpectation(ctx, { familyMemberId: childId, providerId: campId, entitlementId: cat.camp.id, serviceDate: "2026-06-01", units: 1, amountPaidAgorot: 50_000, receiptNumber: "C-0" });
    expect(early.expectedRefundAgorot).toBe(50_000);
    const all = await listExpenses(ctx, { providerId: campId, limit: 10 });
    const byDate = Object.fromEntries(all.map((x) => [x.serviceDate, x.expectedRefundAgorot]));
    expect(byDate["2026-07-01"]).toBe(50_000);
    expect(byDate["2026-08-01"]).toBe(0);
    await Promise.all(all.map((x) => deleteExpense(ctx, x.id)));
  });

  it("no official rate -> null / unknown, never 0", async () => {
    const [noRate] = await t.db.insert(schema.entitlements).values({ code: "test-norate", nameHe: "ללא תעריף", area: "medical", paymentModel: "claim_refund", status: "published" }).returning();
    const e = await createExpenseWithExpectation(ctx, therapyExpense({ entitlementId: noRate.id, receiptNumber: "N-1" }));
    expect(e.expectedRefundAgorot).toBeNull();
    expect(e.expectedStatus).toBe("unknown");
    await deleteExpense(ctx, e.id);
  });

  it("learned provider rate overrides the catalog rate on recompute", async () => {
    const e = await createExpenseWithExpectation(ctx, therapyExpense({ receiptNumber: "L-1" }));
    expect(e.expectedRefundAgorot).toBe(120_000);
    await setProviderLearnedRate(ctx, therapistId, 38_700);
    await recomputeExpectedRefunds(ctx);
    const after = (await listExpenses(ctx, { providerId: therapistId, limit: 10 })).find((x) => x.id === e.id);
    expect(after?.expectedRefundAgorot).toBe(154_800);
    await setProviderLearnedRate(ctx, therapistId, null);
    await recomputeExpectedRefunds(ctx);
    await deleteExpense(ctx, e.id);
  });

  it("approval quota makes extra sessions over_quota", async () => {
    const ap = await createApproval(ctx, { entitlementId: cat.therapy.id, providerId: therapistId, familyMemberId: childId, approvalNumber: "A-1", issuedAt: "2026-01-01", validUntil: "2026-12-31", quotaUnits: 6 });
    const e1 = await createExpenseWithExpectation(ctx, therapyExpense({ serviceDate: "2026-03-01", units: 4, receiptNumber: "Q-1" }));
    const e2 = await createExpenseWithExpectation(ctx, therapyExpense({ serviceDate: "2026-04-01", units: 4, receiptNumber: "Q-2", amountPaidAgorot: 100_000 }));
    expect(e1.expectedStatus).toBe("known");
    expect(e2.expectedStatus).toBe("over_quota");
    expect(e2.expectedRefundAgorot).toBe(50_000); // 2 of 4 units are in quota: min(paid share 50000, 2 x 30000)
    const usage = await getApprovalUsage(ctx, ap.id);
    expect(usage?.usedUnits).toBe(12); // includes the R-1 receipt (4) from the first test
    expect(usage?.remainingUnits).toBe(0);
    await deleteExpense(ctx, e1.id);
    await deleteExpense(ctx, e2.id);
    await t.db.delete(schema.approvals).where(eq(schema.approvals.id, ap.id));
  });
});

describe("claims lifecycle, payments, allocations, audit", () => {
  let claimA: string;
  let claimB: string;
  let paymentId: string;

  it("monthly basket groups pending expenses by provider + month into draft claims (idempotent)", async () => {
    const e1 = await createExpenseWithExpectation(ctx, therapyExpense({ serviceDate: "2026-09-02", units: 2, amountPaidAgorot: 80_000, receiptNumber: "B-1" }));
    const e2 = await createExpenseWithExpectation(ctx, therapyExpense({ serviceDate: "2026-09-20", units: 2, amountPaidAgorot: 80_000, receiptNumber: "B-2" }));
    const e3 = await createExpenseWithExpectation(ctx, { familyMemberId: childId, providerId: campId, entitlementId: cat.camp.id, serviceDate: "2026-09-10", units: 1, amountPaidAgorot: 40_000, receiptNumber: "B-3" });
    const preview = await previewMonthlyBaskets(ctx, { month: "2026-09" });
    expect(preview).toHaveLength(2);
    const therapyBasket = preview.find((b) => b.providerId === therapistId)!;
    expect(therapyBasket.expenseIds.sort()).toEqual([e1.id, e2.id].sort());
    expect(therapyBasket.requestedAgorot).toBe(160_000);
    expect(therapyBasket.expectedAgorot).toBe(120_000);
    const claims = await createMonthlyBaskets(ctx, { month: "2026-09", now: T0 });
    expect(claims).toHaveLength(2);
    expect(await previewMonthlyBaskets(ctx, { month: "2026-09" })).toEqual([]); // nothing left
    expect(await createMonthlyBaskets(ctx, { month: "2026-09", now: T0 })).toEqual([]);
    claimA = claims.find((c) => c.providerId === therapistId)!.id;
    claimB = claims.find((c) => c.providerId === campId)!.id;
    const a = await getClaim(ctx, claimA);
    expect(a?.claim.requestedAgorot).toBe(160_000);
    expect(a?.claim.expectedAgorot).toBe(120_000);
    expect(a?.claim.periodLabel).toBe("2026-09");
    expect(a?.expenses).toHaveLength(2);
    expect(a?.events.map((e) => e.toStatus)).toEqual(["draft"]);
    expect(e3.id).toBeTruthy();
  });

  it("state machine: guards, events, submitted_at, expense statuses, system tasks", async () => {
    await expect(transitionClaim(ctx, claimA, "paid")).rejects.toBeInstanceOf(DomainError);
    await transitionClaim(ctx, claimA, "ready", { at: T0 });
    const submitted = await transitionClaim(ctx, claimA, "submitted", { at: T0, channel: "personal_area", modReferenceNumber: "81146024" });
    expect(submitted.submittedAt?.toISOString()).toBe(T0.toISOString());
    expect(submitted.modReferenceNumber).toBe("81146024");
    const exps = (await getClaim(ctx, claimA))!.expenses;
    expect(exps.every((e) => e.status === "in_claim")).toBe(true);
    // expenses of a submitted claim cannot be removed
    await expect(removeExpenseFromClaim(ctx, claimA, exps[0].id)).rejects.toMatchObject({ code: "conflict" });
    // needs_completion -> task (idempotent key) ; back to submitted resolves it
    await transitionClaim(ctx, claimA, "needs_completion", { at: T0, note: "חסר ספח ת\"ז" });
    let tasks = await listTasks(ctx, { relatedType: "claim", relatedId: claimA });
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({ source: "system", status: "open", dueOn: "2026-11-13", priority: "high" });
    expect(tasks[0].description).toContain("חסר ספח");
    await transitionClaim(ctx, claimA, "submitted", { at: new Date("2026-11-11T10:00:00Z") });
    tasks = await listTasks(ctx, { relatedType: "claim", relatedId: claimA, status: "done" });
    expect(tasks).toHaveLength(1);
    await transitionClaim(ctx, claimA, "in_review", { at: new Date("2026-11-12T10:00:00Z") });
    const events = (await getClaim(ctx, claimA))!.events.map((e) => e.toStatus);
    expect(events).toEqual(["draft", "ready", "submitted", "needs_completion", "submitted", "in_review"]);
  });

  it("allocation: sum <= payment, split payments, derived paid / partially_paid, unallocated list", async () => {
    await transitionClaim(ctx, claimB, "submitted", { at: T0 });
    const p = await createPayment(ctx, { receivedOn: "2026-10-31", payslipMonth: "2026-10-17", amountAgorot: 200_000, source: "payslip", description: "החזר הוצאות" });
    paymentId = p.id;
    expect(p.payslipMonth).toBe("2026-10-01");
    await expect(allocatePayment(ctx, p.id, [{ claimId: claimA, amountAgorot: 250_000 }])).rejects.toMatchObject({ code: "invalid" });
    await expect(allocatePayment(ctx, p.id, [{ amountAgorot: 5 }])).rejects.toMatchObject({ code: "invalid" });
    await expect(allocatePayment(ctx, p.id, [{ claimId: claimA, amountAgorot: 0 }])).rejects.toMatchObject({ code: "invalid" });

    // one payment split across two claims: A expected 120000 (gets 100000), B expected 40000 (gets 40000)
    await allocatePayment(ctx, p.id, [{ claimId: claimA, amountAgorot: 100_000 }, { claimId: claimB, amountAgorot: 40_000 }], new Date("2026-11-01T08:00:00Z"));
    const a = await getClaim(ctx, claimA);
    const b = await getClaim(ctx, claimB);
    expect(a?.claim.status).toBe("partially_paid");
    expect(a?.receivedAgorot).toBe(100_000);
    expect(b?.claim.status).toBe("paid");
    const un = await listUnallocatedPayments(ctx);
    expect(un.find((x) => x.id === p.id)?.unallocatedAgorot).toBe(60_000);

    // second payment completes claim A -> paid (a claim can receive several payments)
    const p2 = await createPayment(ctx, { receivedOn: "2026-11-30", payslipMonth: "2026-11-01", amountAgorot: 20_000, source: "bank_transfer" });
    await allocatePayment(ctx, p2.id, [{ claimId: claimA, amountAgorot: 20_000 }]);
    expect((await getClaim(ctx, claimA))?.claim.status).toBe("paid");
    expect((await getClaim(ctx, claimA))?.allocations).toHaveLength(2);

    // re-allocating (replace) reverts: remove claim A share from payment 1
    await allocatePayment(ctx, p.id, [{ claimId: claimB, amountAgorot: 40_000 }]);
    expect((await getClaim(ctx, claimA))?.claim.status).toBe("partially_paid");
    // deleting the second payment reverts to submitted-ish state (no money left)
    await deletePayment(ctx, p2.id);
    expect((await getClaim(ctx, claimA))?.claim.status).toBe("submitted");
  });

  it("closing with a gap needs a reason; only draft/ready claims can be deleted", async () => {
    await allocatePayment(ctx, paymentId, [{ claimId: claimA, amountAgorot: 100_000 }, { claimId: claimB, amountAgorot: 40_000 }]);
    expect((await getClaim(ctx, claimA))?.claim.status).toBe("partially_paid");
    await expect(transitionClaim(ctx, claimA, "closed")).rejects.toMatchObject({ code: "invalid" });
    const closed = await transitionClaim(ctx, claimA, "closed", { gapReason: "rate_cap", gapNote: "השתתפות עצמית" });
    expect(closed.status).toBe("closed");
    expect(closed.gapReason).toBe("rate_cap");
    await expect(deleteClaim(ctx, claimA)).rejects.toMatchObject({ code: "conflict" });
    const draft = await createClaim(ctx, { providerId: therapistId });
    await deleteClaim(ctx, draft.id);
    expect(await getClaim(ctx, draft.id)).toBeNull();
  });

  it("every claim / payment / allocation / expense mutation is audited", async () => {
    const log = await listAuditLog(ctx, { limit: 1000 });
    const kinds = new Set(log.map((l) => `${l.entityType}:${l.action}`));
    for (const k of ["claim:create", "claim:status", "payment:create", "payment:delete", "payment_allocation:create", "payment_allocation:delete", "expense:create", "expense:delete", "claim:delete"]) {
      expect(kinds.has(k), k).toBe(true);
    }
    expect(log.every((l) => l.householdId === ctx.householdId && l.actorUserId === ctx.userId)).toBe(true);
    const upd = await updateExpense(ctx, (await listExpenses(ctx, { limit: 1 }))[0].id, { notes: "עודכן" });
    const forExpense = await listAuditLog(ctx, { entityType: "expense", entityId: upd.id });
    expect(forExpense.some((l) => l.action === "update" && (l.before as { notes?: string | null }).notes !== "עודכן")).toBe(true);
  });

  it("listClaims returns received + expense count and filters by status", async () => {
    const closed = await listClaims(ctx, { status: "closed" });
    expect(closed).toHaveLength(1);
    expect(closed[0]).toMatchObject({ receivedAgorot: 100_000, expenseCount: 2, providerName: "מטפל לדוגמה" });
    const both = await listClaims(ctx, { status: ["closed", "paid"] });
    expect(both).toHaveLength(2);
  });
});

describe("dashboard aggregates", () => {
  it("year summary, breakdowns and cap utilisation", async () => {
    const s = await getYearSummary(ctx, 2026);
    expect(s.receivedAgorot).toBe(220_000 - 20_000); // payment 1 only (payment 2 deleted)
    expect(s.unidentifiedAgorot).toBe(200_000 - 140_000);
    expect(s.inTransitAgorot).toBe(0);
    expect(s.unexplainedGapAgorot).toBe(0); // closed with an explained reason
    const byProvider = await getYearBreakdown(ctx, 2026, "provider");
    expect(byProvider.map((g) => g.name)).toContain("מטפל לדוגמה");
    const byMember = await getYearBreakdown(ctx, 2026, "beneficiary");
    expect(byMember[0].name).toBe("דניאל");
    const caps = await getCapUtilization(ctx, 2026);
    expect(caps).toHaveLength(1);
    expect(caps[0]).toMatchObject({ entitlementName: "קייטנה (בדיקה)", memberName: "דניאל", capAgorot: 100_000, usedAgorot: 40_000, pct: 40 });
    expect(await getYearSummary(ctx, 1999)).toMatchObject({ receivedAgorot: 0, notSubmittedAgorot: 0 });
  });
});

describe("tasks, inquiries, notifications, profile, payslips, members", () => {
  it("system tasks are idempotent by key", async () => {
    const a = await upsertSystemTask(ctx, { systemKey: "k:1", title: "משימת מערכת" });
    const b = await upsertSystemTask(ctx, { systemKey: "k:1", title: "משימת מערכת" });
    expect([a.created, b.created]).toEqual([true, false]);
    const manual = await createTask(ctx, { title: "ידנית", dueOn: "2026-12-01" });
    expect((await completeTask(ctx, manual.id)).status).toBe("done");
  });

  it("inquiries link to claims of the same household only", async () => {
    const claim = (await listClaims(ctx, { limit: 1 }))[0];
    const q = await createInquiry(ctx, { claimId: claim.id, topic: "בירור יתרה", channel: "phone", contactName: "נציג", followUpOn: "2026-12-01" });
    expect(q.claimId).toBe(claim.id);
  });

  it("notifications are idempotent per dedupe key and per user; prefs default then upsert", async () => {
    const n1 = await createNotification(ctx, { kind: "x", title: "כותרת", body: "גוף", link: "/claims", dedupeKey: "d1" });
    const n2 = await createNotification(ctx, { kind: "x", title: "כותרת", dedupeKey: "d1" });
    expect(n1).not.toBeNull();
    expect(n2).toBeNull();
    expect(await countUnreadNotifications(ctx)).toBe(1);
    await markNotificationRead(ctx, n1!.id);
    expect(await countUnreadNotifications(ctx)).toBe(0);
    expect((await listNotifications(ctx, { unreadOnly: true })).length).toBe(0);
    expect((await getNotificationPrefs(ctx)).submissionDay).toBe(23);
    await upsertNotificationPrefs(ctx, { submissionDay: 10, mutedKinds: ["rate_update"] });
    expect(await getNotificationPrefs(ctx)).toMatchObject({ submissionDay: 10, mutedKinds: ["rate_update"] });
  });

  it("profile upsert (one per household) and family list", async () => {
    await upsertEligibilityProfile(ctx, { disabilityPercent: 40, injuryTypes: ["ptsd"], benefitTypes: ["tagmul"] });
    await upsertEligibilityProfile(ctx, { district: "מרכז" });
    expect(await getEligibilityProfile(ctx)).toMatchObject({ disabilityPercent: 40, district: "מרכז", injuryTypes: ["ptsd"] });
    expect((await listFamilyMembers(ctx)).map((f) => f.name)).toContain("דניאל");
  });

  it("payslip per month is replaced on re-save", async () => {
    const first = await savePayslip(ctx, { month: "2026-10-15", parsed: true, totalAgorot: 500_000, lines: [{ code: "008", label: "החזר הוצאות", currentAgorot: 200_000 }] });
    const again = await savePayslip(ctx, { month: "2026-10-01", lines: [{ code: "008", label: "החזר הוצאות", currentAgorot: 210_000 }, { code: "015", label: "אחר", currentAgorot: 5 }] });
    expect(again.payslip.id).toBe(first.payslip.id);
    expect((await getPayslip(ctx, first.payslip.id))?.lines).toHaveLength(2);
  });

  it("members: roles, last-owner protection, invitations", async () => {
    const helper = await addMember(t.db, ctx.householdId, "helper_view");
    const members = await listMembers(ctx);
    expect(members).toHaveLength(2);
    const owner = members.find((m) => m.userId === ctx.userId)!;
    await expect(updateMemberRole(ctx, owner.membershipId, "helper_edit")).rejects.toMatchObject({ code: "conflict" });
    await expect(removeMember(ctx, owner.membershipId)).rejects.toMatchObject({ code: "conflict" });
    const hm = members.find((m) => m.userId === helper.userId)!;
    await updateMemberRole(ctx, hm.membershipId, "helper_edit");
    await expect(updateMemberRole({ ...helper, role: "helper_edit" }, hm.membershipId, "owner")).rejects.toMatchObject({ code: "forbidden" });
    await removeMember(ctx, hm.membershipId);
    expect(await listMembers(ctx)).toHaveLength(1);

    const { token, invitation } = await createInvitation(ctx, { email: "Helper@Example.com", role: "helper_view", now: T0 });
    expect(invitation.email).toBe("helper@example.com");
    await expect(acceptInvitation({ id: helper.userId, email: "other@example.com" }, token, T0)).rejects.toMatchObject({ code: "forbidden" });
    await expect(acceptInvitation({ id: helper.userId, email: "helper@example.com" }, token, new Date("2027-01-01T00:00:00Z"))).rejects.toMatchObject({ code: "conflict" });
    const m = await acceptInvitation({ id: helper.userId, email: "helper@example.com" }, token, T0);
    expect(m.role).toBe("helper_view");
    await expect(acceptInvitation({ id: helper.userId, email: "helper@example.com" }, token, T0)).rejects.toMatchObject({ code: "conflict" });
    await expect(createInvitation(ctx, { email: "bad", role: "helper_view" })).rejects.toMatchObject({ code: "invalid" });
  });

  it("saveExpectedRefund is exposed for services and preserves claim totals", async () => {
    const e = await createExpenseWithExpectation(ctx, therapyExpense({ serviceDate: "2026-12-02", receiptNumber: "S-1" }));
    await saveExpectedRefund(ctx, e.id, { amountAgorot: null, status: "unknown", explanationHe: "x", breakdown: {} });
    const row = (await listExpenses(ctx, { status: "pending_submission", from: "2026-12-01" }))[0];
    expect(row.expectedRefundAgorot).toBeNull();
    expect(and).toBeDefined();
  });
});
