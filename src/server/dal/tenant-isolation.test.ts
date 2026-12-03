import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { schema } from "@/db";
import type { TenantContext } from "@/lib/tenant";
import { addMember, makeHousehold, makeUser, seedCatalogFixture, setupTestDb, type TestDb } from "@/test/db";
import * as dal from "./index";

/**
 * TENANT ISOLATION. Household B (owner) calls EVERY tenant DAL function with the ids of household A's data.
 * Allowed outcomes: a DomainError, or a result that contains nothing of A. Afterwards A's data must be byte-identical.
 * A meta-test fails when a new exported DAL function has no case here (add one, or list it as IGNORED with a reason).
 */

const IGNORED: Record<string, string> = {
  DomainError: "class",
  forbidden: "error factory",
  notFound: "error factory",
  invalid: "error factory",
  conflict: "error factory",
  runAction: "wrapper",
  expenseDedupeHash: "pure",
  hashInviteToken: "pure",
  allocatedByClaim: "internal, explicit householdId",
  applyClaimTransition: "internal, runs inside a checked transaction",
  applyDerivedClaimStatus: "internal, runs inside a checked transaction",
  setClaimStatusManualTx: "internal, runs inside a checked transaction",
  inquiryFollowUpKey: "pure",
  acceptInvitation: "global by design: authorised by the secret token + matching e-mail",
  // GLOBAL catalog (no tenant data)
  listEntitlements: "global catalog",
  getEntitlementById: "global catalog",
  getEntitlementByCode: "global catalog",
  getPublishedEntitlementByCode: "global catalog",
  listRates: "global catalog",
  toRateInput: "pure",
  toCatalogEntitlement: "pure",
  loadCatalogForEngines: "global catalog",
  getEntitlementWithCitationsById: "global catalog",
  listPayslipCodes: "global catalog",
  listOfficialContacts: "global catalog",
  listReviewQueue: "platform admin",
  resolveReviewItem: "platform admin",
  setEntitlementReview: "platform admin",
};

let t: TestDb;
let A: TenantContext;
let B: TenantContext;
let a: Record<string, string>;
let marker: string[];
let bPayment: string;
const T0 = new Date("2026-11-10T10:00:00Z");

async function snapshotA() {
  const tables = [
    schema.eligibilityProfiles, schema.familyMembers, schema.providers, schema.approvals, schema.expenses, schema.documents, schema.claims,
    schema.claimExpenses, schema.claimStatusEvents, schema.payments, schema.paymentAllocations, schema.payslips, schema.payslipLines,
    schema.inquiries, schema.tasks, schema.notifications, schema.notificationPrefs, schema.householdEntitlements, schema.auditLog, schema.memberships, schema.householdInvitations,
  ] as const;
  const out: Record<string, unknown> = {};
  for (const tb of tables) {
    const rows = await t.db.select().from(tb as never).where(eq((tb as unknown as { householdId: never }).householdId, A.householdId));
    out[String(tables.indexOf(tb))] = JSON.stringify((rows as { id?: string }[]).sort((x, y) => String(x.id).localeCompare(String(y.id))));
  }
  const ps = await t.db.select().from(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.userId, A.userId));
  out.push = JSON.stringify(ps);
  return out;
}

beforeAll(async () => {
  t = await setupTestDb();
  A = await makeHousehold(t.db, "owner", "A");
  B = await makeHousehold(t.db, "owner", "B");
  const cat = await seedCatalogFixture(t.db);
  const member = await dal.createFamilyMember(A, { name: "סוד-A-ילד", relation: "child", birthDate: "2018-01-01" });
  const provider = await dal.createProvider(A, { name: "סוד-A-ספק", kind: "therapist", entitlementId: cat.therapy.id });
  const approval = await dal.createApproval(A, { entitlementId: cat.therapy.id, providerId: provider.id, approvalNumber: "סוד-A-אישור", quotaUnits: 5 });
  const expense = await dal.createExpense(A, { familyMemberId: member.id, providerId: provider.id, entitlementId: cat.therapy.id, serviceDate: "2026-10-01", units: 2, amountPaidAgorot: 70_000, receiptNumber: "סוד-A-קבלה" });
  const doc = await dal.createDocumentRecord(A, { kind: "receipt", storageKey: "a/סוד-A-מפתח", mime: "image/png", sha256: "a".repeat(64), size: 5, originalName: "סוד-A.png" });
  const claim = await dal.createClaimFromExpenses(A, [expense.id], { now: T0 });
  const payment = await dal.createPayment(A, { receivedOn: "2026-10-31", amountAgorot: 50_000, source: "payslip", description: "סוד-A-תשלום" });
  const { payslip, lines } = await dal.savePayslip(A, { month: "2026-10-01", documentId: doc.id, lines: [{ code: "008", label: "סוד-A-שורה", currentAgorot: 50_000 }] });
  await dal.transitionClaim(A, claim.id, "submitted", { at: T0 });
  await dal.allocatePayment(A, payment.id, [{ claimId: claim.id, amountAgorot: 20_000 }], T0);
  const alloc = (await dal.getPayment(A, payment.id))!.allocations[0];
  const inquiry = await dal.createInquiry(A, { claimId: claim.id, topic: "סוד-A-בירור" });
  const task = await dal.createTask(A, { title: "סוד-A-משימה" });
  await dal.upsertSystemTask(A, { systemKey: "sys:A", title: "סוד-A-מערכת" });
  const notif = (await dal.createNotification(A, { kind: "x", title: "סוד-A-התראה", dedupeKey: "k-A" }))!;
  await dal.addPushSubscription(A, { endpoint: "https://push.example/סוד-A", p256dh: "p", auth: "a" });
  await dal.upsertNotificationPrefs(A, { submissionDay: 5 });
  await dal.setHouseholdEntitlement(A, cat.therapy.id, { state: "active", notes: "סוד-A-הערה" });
  const inv = await dal.createInvitation(A, { email: "סוד-a@example.com".replace("סוד-", "secret"), role: "helper_view", now: T0 });
  const members = await dal.listMembers(A);
  await dal.upsertEligibilityProfile(A, { disabilityPercent: 55, notes: "סוד-A-פרופיל" });
  a = {
    member: member.id, provider: provider.id, approval: approval.id, expense: expense.id, doc: doc.id, claim: claim.id, payment: payment.id,
    payslip: payslip.id, line: lines[0].id, alloc: alloc.id, inquiry: inquiry.id, task: task.id, notif: notif.id, inv: inv.invitation.id,
    membership: members[0].membershipId, ent: cat.therapy.id, ent2: cat.camp.id,
  };
  marker = [...Object.entries(a).filter(([k]) => !k.startsWith("ent")).map(([, v]) => v), A.householdId, A.userId, "סוד-A", "https://push.example/סוד-A"];
  bPayment = (await dal.createPayment(B, { receivedOn: "2026-10-31", amountAgorot: 10_000, source: "bank_transfer" })).id;
}, 90_000);
afterAll(async () => {
  await t.close();
});

type Case = () => Promise<unknown>;
const cases = (): Record<string, Case> => ({
  getEligibilityProfile: () => dal.getEligibilityProfile(B),
  upsertEligibilityProfile: () => dal.upsertEligibilityProfile(B, { district: "B-district" }),
  listFamilyMembers: () => dal.listFamilyMembers(B, { includeInactive: true }),
  getFamilyMember: () => dal.getFamilyMember(B, a.member),
  createFamilyMember: () => dal.createFamilyMember(B, { name: "B-ילד", relation: "child" }),
  updateFamilyMember: () => dal.updateFamilyMember(B, a.member, { name: "hacked" }),
  setFamilyMemberActive: () => dal.setFamilyMemberActive(B, a.member, false),
  deleteFamilyMember: () => dal.deleteFamilyMember(B, a.member),
  ensureSelfMember: () => dal.ensureSelfMember(B, "B"),
  listProviders: () => dal.listProviders(B),
  getProvider: () => dal.getProvider(B, a.provider),
  createProvider: () => dal.createProvider(B, { name: "B-ספק", kind: "other" }),
  updateProvider: () => dal.updateProvider(B, a.provider, { name: "hacked" }),
  setProviderActive: () => dal.setProviderActive(B, a.provider, false),
  setProviderLearnedRate: () => dal.setProviderLearnedRate(B, a.provider, 1),
  deleteProvider: () => dal.deleteProvider(B, a.provider),
  listApprovals: () => dal.listApprovals(B, { providerId: a.provider }),
  getApproval: () => dal.getApproval(B, a.approval),
  createApproval: () => dal.createApproval(B, { entitlementId: a.ent, providerId: a.provider }),
  updateApproval: () => dal.updateApproval(B, a.approval, { approvalNumber: "hacked" }),
  deleteApproval: () => dal.deleteApproval(B, a.approval),
  getApprovalUsage: () => dal.getApprovalUsage(B, a.approval),
  listExpenses: () => dal.listExpenses(B, { providerId: a.provider }),
  getExpense: () => dal.getExpense(B, a.expense),
  findDuplicateExpense: () => dal.findDuplicateExpense(B, { providerId: a.provider, familyMemberId: a.member, serviceDate: "2026-10-01", amountPaidAgorot: 70_000, receiptNumber: "סוד-A-קבלה" }),
  createExpense: () => dal.createExpense(B, { familyMemberId: a.member, providerId: a.provider, entitlementId: a.ent, serviceDate: "2026-10-01", units: 1, amountPaidAgorot: 1 }),
  updateExpense: () => dal.updateExpense(B, a.expense, { notes: "hacked" }),
  setExpenseStatus: () => dal.setExpenseStatus(B, a.expense, "rejected"),
  deleteExpense: () => dal.deleteExpense(B, a.expense),
  saveExpectedRefund: () => dal.saveExpectedRefund(B, a.expense, { amountAgorot: 1, status: "known", explanationHe: "hacked", breakdown: {} }),
  listExpensesForRecompute: () => dal.listExpensesForRecompute(B),
  listProviderExpenseMonths: () => dal.listProviderExpenseMonths(B, "2000-01-01"),
  listDocuments: () => dal.listDocuments(B),
  getDocument: () => dal.getDocument(B, a.doc),
  createDocumentRecord: () => dal.createDocumentRecord(B, { kind: "receipt", storageKey: "b/x", mime: "image/png", sha256: "b".repeat(64), entityType: "claim", entityId: a.claim }).then((d) => ({ ...d, entityId: null })),
  linkDocument: () => dal.linkDocument(B, a.doc, "claim", a.claim),
  deleteDocumentRecord: () => dal.deleteDocumentRecord(B, a.doc),
  listClaims: () => dal.listClaims(B),
  getClaim: () => dal.getClaim(B, a.claim),
  getClaimAllocations: () => dal.getClaimAllocations(B, a.claim),
  listClaimStatusEvents: () => dal.listClaimStatusEvents(B, a.claim),
  createClaim: () => dal.createClaim(B, { providerId: a.provider }),
  createClaimFromExpenses: () => dal.createClaimFromExpenses(B, [a.expense]),
  previewMonthlyBaskets: () => dal.previewMonthlyBaskets(B),
  createMonthlyBaskets: () => dal.createMonthlyBaskets(B),
  addExpensesToClaim: () => dal.addExpensesToClaim(B, a.claim, [a.expense]),
  removeExpenseFromClaim: () => dal.removeExpenseFromClaim(B, a.claim, a.expense),
  updateClaim: () => dal.updateClaim(B, a.claim, { notes: "hacked" }),
  deleteClaim: () => dal.deleteClaim(B, a.claim),
  resubmitClaim: () => dal.resubmitClaim(B, a.claim),
  getResubmissionLinks: () => dal.getResubmissionLinks(B, a.claim),
  addPaymentToClaim: () => dal.addPaymentToClaim(B, a.claim, { receivedOn: "2026-10-31", amountAgorot: 5, source: "payslip" }),
  transitionClaim: () => dal.transitionClaim(B, a.claim, "in_review"),
  listPayments: () => dal.listPayments(B),
  listUnallocatedPayments: () => dal.listUnallocatedPayments(B),
  getPayment: () => dal.getPayment(B, a.payment),
  createPayment: () => dal.createPayment(B, { receivedOn: "2026-10-31", amountAgorot: 5, payslipLineId: a.line }),
  updatePayment: () => dal.updatePayment(B, a.payment, { amountAgorot: 1_000_000 }),
  deletePayment: () => dal.deletePayment(B, a.payment),
  allocatePayment: async () => {
    await expect(dal.allocatePayment(B, a.payment, [{ claimId: a.claim, amountAgorot: 1 }])).rejects.toMatchObject({ code: "not_found" });
    // own payment, foreign claim
    return dal.allocatePayment(B, bPayment, [{ claimId: a.claim, amountAgorot: 1 }]);
  },
  removeAllocation: () => dal.removeAllocation(B, a.alloc),
  createPaymentTx: () => t.db.transaction((tx) => dal.createPaymentTx(tx, B, { receivedOn: "2026-10-31", amountAgorot: 5, payslipLineId: a.line })),
  allocatePaymentTx: () => t.db.transaction((tx) => dal.allocatePaymentTx(tx, B, a.payment, [{ claimId: a.claim, amountAgorot: 1 }])),
  claimPayslipLineTx: async () => (await t.db.transaction((tx) => dal.claimPayslipLineTx(tx, B, a.line))) ?? {},
  isStorageKeyInUse: async () => ({ inUse: await dal.isStorageKeyInUse(B, "a/סוד-A-מפתח") }),
  listPayslips: () => dal.listPayslips(B),
  getPayslip: () => dal.getPayslip(B, a.payslip),
  getPayslipByMonth: () => dal.getPayslipByMonth(B, "2026-10-01"),
  savePayslip: () => dal.savePayslip(B, { month: "2026-10-01", documentId: a.doc }),
  setPayslipLineMatched: () => dal.setPayslipLineMatched(B, a.line, true),
  getPayslipLine: () => dal.getPayslipLine(B, a.line),
  deletePayslip: () => dal.deletePayslip(B, a.payslip),
  listInquiries: () => dal.listInquiries(B, { claimId: a.claim }),
  getInquiry: () => dal.getInquiry(B, a.inquiry),
  createInquiry: () => dal.createInquiry(B, { topic: "x", claimId: a.claim }),
  updateInquiry: () => dal.updateInquiry(B, a.inquiry, { topic: "hacked" }),
  deleteInquiry: () => dal.deleteInquiry(B, a.inquiry),
  listTasks: () => dal.listTasks(B),
  getTask: () => dal.getTask(B, a.task),
  createTask: () => dal.createTask(B, { title: "B-משימה", relatedId: a.claim, relatedType: "claim" }).then((x) => ({ ...x, relatedId: null })),
  updateTask: () => dal.updateTask(B, a.task, { title: "hacked" }),
  completeTask: () => dal.completeTask(B, a.task),
  reopenTask: () => dal.reopenTask(B, a.task),
  snoozeTask: () => dal.snoozeTask(B, a.task, "2030-01-01"),
  deleteTask: () => dal.deleteTask(B, a.task),
  upsertSystemTask: () => dal.upsertSystemTask(B, { systemKey: "sys:A", title: "B-מערכת" }),
  resolveSystemTasks: () => dal.resolveSystemTasks(B, "sys:"),
  dedupeSystemTasks: () => dal.dedupeSystemTasks(B),
  listNotifications: () => dal.listNotifications(B),
  countUnreadNotifications: () => dal.countUnreadNotifications(B),
  createNotification: () => dal.createNotification(B, { kind: "x", title: "B", dedupeKey: "k-A" }),
  markNotificationRead: () => dal.markNotificationRead(B, a.notif),
  markAllNotificationsRead: () => dal.markAllNotificationsRead(B),
  getNotificationPrefs: () => dal.getNotificationPrefs(B),
  upsertNotificationPrefs: () => dal.upsertNotificationPrefs(B, { submissionDay: 9 }),
  listPushSubscriptions: () => dal.listPushSubscriptions(B),
  addPushSubscription: () => dal.addPushSubscription(B, { endpoint: "https://push.example/סוד-A", p256dh: "x", auth: "x" }),
  removePushSubscription: () => dal.removePushSubscription(B, "https://push.example/סוד-A"),
  listNotificationsSince: () => dal.listNotificationsSince(B, new Date(0)),
  markNotificationDelivered: () => dal.markNotificationDelivered(B, a.notif, ["email"]),
  listMembers: () => dal.listMembers(B),
  updateMemberRole: () => dal.updateMemberRole(B, a.membership, "helper_view"),
  removeMember: () => dal.removeMember(B, a.membership),
  listInvitations: () => dal.listInvitations(B),
  createInvitation: () => dal.createInvitation(B, { email: "b-helper@example.com", role: "helper_edit" }).then((r) => r.invitation),
  revokeInvitation: () => dal.revokeInvitation(B, a.inv),
  listHouseholdEntitlements: () => dal.listHouseholdEntitlements(B),
  getHouseholdEntitlement: () => dal.getHouseholdEntitlement(B, a.ent),
  setHouseholdEntitlement: () => dal.setHouseholdEntitlement(B, a.ent2, { state: "active" }),
  listAuditLog: () => dal.listAuditLog(B, { limit: 1000 }),
  getYearSummary: () => dal.getYearSummary(B, 2026),
  getYearBreakdown: async () => [...(await dal.getYearBreakdown(B, 2026, "provider")), ...(await dal.getYearBreakdown(B, 2026, "beneficiary"))],
  getCapUtilization: () => dal.getCapUtilization(B, 2026),
  listActiveYears: () => dal.listActiveYears(B),
  listExpensesByIds: () => dal.listExpensesByIds(B, [a.expense]),
  getClaimForExpense: async () => (await dal.getClaimForExpense(B, a.expense)) ?? {},
  findDocumentBySha256: async () => (await dal.findDocumentBySha256(B, "a".repeat(64))) ?? {},
  listDocumentsForEntities: () => dal.listDocumentsForEntities(B, "expense", [a.expense]),
  getExpenseClaimInfo: async () => Object.fromEntries(await dal.getExpenseClaimInfo(B, [a.expense])),
  setClaimStatusManual: () => dal.setClaimStatusManual(B, a.claim, "paid"),
  setReceiptStatus: () => dal.setReceiptStatus(B, a.expense, "paid"),
  submitReceiptsNow: () => dal.submitReceiptsNow(B, [a.expense]),
  reopenDueSnoozedTasks: () => dal.reopenDueSnoozedTasks(B, "2999-01-01"),
  addTaskNote: () => dal.addTaskNote(B, a.task, "hacked"),
  listTaskEvents: () => dal.listTaskEvents(B, a.task),
});

describe("tenant isolation", () => {
  it("every exported DAL function has an isolation case (or an explicit reason to be ignored)", () => {
    const fns = Object.entries(dal).filter(([, v]) => typeof v === "function").map(([k]) => k);
    const covered = new Set([...Object.keys(cases()), ...Object.keys(IGNORED)]);
    expect(fns.filter((f) => !covered.has(f))).toEqual([]);
    const stale = [...Object.keys(cases())].filter((c) => !fns.includes(c));
    expect(stale).toEqual([]);
  });

  it("household B cannot read or change anything of household A through any DAL function", async () => {
    const before = await snapshotA();
    const failures: string[] = [];
    for (const [name, fn] of Object.entries(cases())) {
      try {
        const result = await fn();
        const json = JSON.stringify(result ?? null);
        const leaked = marker.filter((m) => json.includes(m));
        if (leaked.length) failures.push(`${name} leaked ${leaked.join(",")}`);
      } catch (e) {
        if (!(e instanceof dal.DomainError) && !(e as Error).name.includes("AssertionError")) failures.push(`${name} threw non-domain error: ${(e as Error).message}`);
        if ((e as Error).name.includes("AssertionError")) failures.push(`${name}: ${(e as Error).message}`);
      }
    }
    expect(failures).toEqual([]);
    expect(await snapshotA()).toEqual(before);
  });

  it("A can still read all of its own data afterwards", async () => {
    expect((await dal.getClaim(A, a.claim))?.claim.id).toBe(a.claim);
    expect((await dal.listExpenses(A)).length).toBe(1);
    expect((await dal.getPayment(A, a.payment))?.allocations).toHaveLength(1);
    expect(await dal.getFamilyMember(A, a.member)).not.toBeNull();
  });
});

describe("helper_view cannot write", () => {
  it("every mutating DAL function rejects a read-only helper, while reads keep working", async () => {
    const hv = { ...(await addMember(t.db, A.householdId, "helper_view")) } as TenantContext;
    const he = await addMember(t.db, A.householdId, "helper_edit");
    const writes: Record<string, Case> = {
      upsertEligibilityProfile: () => dal.upsertEligibilityProfile(hv, { district: "x" }),
      createFamilyMember: () => dal.createFamilyMember(hv, { name: "x", relation: "child" }),
      updateFamilyMember: () => dal.updateFamilyMember(hv, a.member, { name: "x" }),
      setFamilyMemberActive: () => dal.setFamilyMemberActive(hv, a.member, false),
      deleteFamilyMember: () => dal.deleteFamilyMember(hv, a.member),
      createProvider: () => dal.createProvider(hv, { name: "x", kind: "other" }),
      updateProvider: () => dal.updateProvider(hv, a.provider, { name: "x" }),
      setProviderActive: () => dal.setProviderActive(hv, a.provider, false),
      setProviderLearnedRate: () => dal.setProviderLearnedRate(hv, a.provider, 5),
      deleteProvider: () => dal.deleteProvider(hv, a.provider),
      createApproval: () => dal.createApproval(hv, { entitlementId: a.ent }),
      updateApproval: () => dal.updateApproval(hv, a.approval, { notes: "x" }),
      deleteApproval: () => dal.deleteApproval(hv, a.approval),
      createExpense: () => dal.createExpense(hv, { familyMemberId: a.member, providerId: a.provider, entitlementId: a.ent, serviceDate: "2026-01-01", amountPaidAgorot: 1 }),
      updateExpense: () => dal.updateExpense(hv, a.expense, { notes: "x" }),
      setExpenseStatus: () => dal.setExpenseStatus(hv, a.expense, "rejected"),
      deleteExpense: () => dal.deleteExpense(hv, a.expense),
      saveExpectedRefund: () => dal.saveExpectedRefund(hv, a.expense, { amountAgorot: 1, status: "known", explanationHe: "x", breakdown: {} }),
      createDocumentRecord: () => dal.createDocumentRecord(hv, { kind: "other", storageKey: "k", mime: "image/png", sha256: "c".repeat(64) }),
      linkDocument: () => dal.linkDocument(hv, a.doc, null, null),
      deleteDocumentRecord: () => dal.deleteDocumentRecord(hv, a.doc),
      createClaim: () => dal.createClaim(hv, {}),
      createClaimFromExpenses: () => dal.createClaimFromExpenses(hv, [a.expense]),
      createMonthlyBaskets: () => dal.createMonthlyBaskets(hv),
      addExpensesToClaim: () => dal.addExpensesToClaim(hv, a.claim, [a.expense]),
      removeExpenseFromClaim: () => dal.removeExpenseFromClaim(hv, a.claim, a.expense),
      updateClaim: () => dal.updateClaim(hv, a.claim, { notes: "x" }),
      deleteClaim: () => dal.deleteClaim(hv, a.claim),
      resubmitClaim: () => dal.resubmitClaim(hv, a.claim),
      addPaymentToClaim: () => dal.addPaymentToClaim(hv, a.claim, { receivedOn: "2026-01-01", amountAgorot: 5, source: "payslip" }),
      transitionClaim: () => dal.transitionClaim(hv, a.claim, "in_review"),
      createPayment: () => dal.createPayment(hv, { receivedOn: "2026-01-01", amountAgorot: 5 }),
      updatePayment: () => dal.updatePayment(hv, a.payment, { amountAgorot: 5 }),
      deletePayment: () => dal.deletePayment(hv, a.payment),
      allocatePayment: () => dal.allocatePayment(hv, a.payment, []),
      createPaymentTx: () => t.db.transaction((tx) => dal.createPaymentTx(tx, hv, { receivedOn: "2026-01-01", amountAgorot: 5 })),
      allocatePaymentTx: () => t.db.transaction((tx) => dal.allocatePaymentTx(tx, hv, a.payment, [])),
      claimPayslipLineTx: () => t.db.transaction((tx) => dal.claimPayslipLineTx(tx, hv, a.line)),
      removeAllocation: () => dal.removeAllocation(hv, a.alloc),
      savePayslip: () => dal.savePayslip(hv, { month: "2026-01-01" }),
      setPayslipLineMatched: () => dal.setPayslipLineMatched(hv, a.line, true),
      deletePayslip: () => dal.deletePayslip(hv, a.payslip),
      createInquiry: () => dal.createInquiry(hv, { topic: "x" }),
      updateInquiry: () => dal.updateInquiry(hv, a.inquiry, { topic: "x" }),
      deleteInquiry: () => dal.deleteInquiry(hv, a.inquiry),
      createTask: () => dal.createTask(hv, { title: "x" }),
      updateTask: () => dal.updateTask(hv, a.task, { title: "x" }),
      completeTask: () => dal.completeTask(hv, a.task),
      reopenTask: () => dal.reopenTask(hv, a.task),
      snoozeTask: () => dal.snoozeTask(hv, a.task, "2030-01-01"),
      deleteTask: () => dal.deleteTask(hv, a.task),
      upsertSystemTask: () => dal.upsertSystemTask(hv, { systemKey: "z", title: "x" }),
      resolveSystemTasks: () => dal.resolveSystemTasks(hv, "x"),
      dedupeSystemTasks: () => dal.dedupeSystemTasks(hv),
      setHouseholdEntitlement: () => dal.setHouseholdEntitlement(hv, a.ent, { state: "dismissed" }),
      updateMemberRole: () => dal.updateMemberRole(hv, a.membership, "helper_view"),
      removeMember: () => dal.removeMember(hv, a.membership),
      createInvitation: () => dal.createInvitation(hv, { email: "x@example.com", role: "helper_view" }),
      revokeInvitation: () => dal.revokeInvitation(hv, a.inv),
      listInvitations: () => dal.listInvitations(hv),
      listAuditLog: () => dal.listAuditLog(hv),
      ensureSelfMember: async () => {
        // only creates when missing: A already has no "self" member, so this must be forbidden too
        return dal.ensureSelfMember(hv, "x");
      },
    };
    for (const [name, fn] of Object.entries(writes)) {
      await expect(fn(), name).rejects.toMatchObject({ code: "forbidden" });
    }
    // reads work
    expect((await dal.listClaims(hv)).length).toBeGreaterThan(0);
    expect((await dal.listExpenses(hv)).length).toBeGreaterThan(0);
    expect(await dal.getYearSummary(hv, 2026)).toBeTruthy();
    // helper_edit can write but is not an owner
    await expect(dal.updateMemberRole(he, a.membership, "helper_view")).rejects.toMatchObject({ code: "forbidden" });
    expect((await dal.createTask(he, { title: "helper edit may write" })).title).toBeTruthy();
    expect(await makeUser(t.db)).toBeTruthy();
  });
});
