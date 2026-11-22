import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addMember, makeHousehold, seedCatalogFixture, setupTestDb, type TestDb } from "@/test/db";
import type { TenantContext } from "@/lib/tenant";
import { createExpenseWithExpectation } from "@/server/services/expenses";
import {
  createClaimFromExpenses,
  createFamilyMember,
  createPayment,
  addPaymentToClaim,
  allocatePayment,
  listPayments,
  createProvider,
  getClaim,
  getResubmissionLinks,
  listAuditLog,
  listExpenses,
  listTasks,
  resubmitClaim,
  transitionClaim,
} from "./index";

let t: TestDb;
let ctx: TenantContext;
let other: TenantContext;
let providerId: string;
let memberId: string;
let entId: string;
const T0 = new Date("2026-11-10T10:00:00Z");

beforeAll(async () => {
  t = await setupTestDb();
  ctx = await makeHousehold(t.db, "owner", "R1");
  other = await makeHousehold(t.db, "owner", "R2");
  const cat = await seedCatalogFixture(t.db);
  entId = cat.therapy.id;
  memberId = (await createFamilyMember(ctx, { name: "דניאל", relation: "child", birthDate: "2017-03-01" })).id;
  providerId = (await createProvider(ctx, { name: "מטפל", kind: "therapist", entitlementId: entId, chargesVat: false })).id;
}, 60_000);
afterAll(async () => {
  await t.close();
});

async function submittedClaim(receipt: string) {
  const e = await createExpenseWithExpectation(ctx, { familyMemberId: memberId, providerId, entitlementId: entId, serviceDate: "2026-10-05", units: 4, amountPaidAgorot: 200_000, receiptNumber: receipt });
  const claim = await createClaimFromExpenses(ctx, [e.id], { now: T0 });
  await transitionClaim(ctx, claim.id, "submitted", { at: T0 });
  return { claim, expenseId: e.id };
}

describe("resubmitClaim", () => {
  it("moves the receipts of a rejected claim into a new draft, links both claims and audits", async () => {
    const { claim, expenseId } = await submittedClaim("RS-1");
    await expect(resubmitClaim(ctx, claim.id)).rejects.toMatchObject({ code: "conflict" }); // still submitted
    await transitionClaim(ctx, claim.id, "rejected", { note: "חסר מסמך", at: T0 });
    expect((await listExpenses(ctx)).find((x) => x.id === expenseId)?.status).toBe("rejected");

    const fresh = await resubmitClaim(ctx, claim.id, T0);
    expect(fresh.status).toBe("draft");
    const nu = await getClaim(ctx, fresh.id);
    const old = await getClaim(ctx, claim.id);
    expect(nu?.expenses.map((e) => e.id)).toEqual([expenseId]);
    expect(nu?.expenses[0].status).toBe("pending_submission");
    expect(nu?.claim.requestedAgorot).toBe(200_000);
    expect(old?.expenses).toHaveLength(0);
    expect(old?.claim.requestedAgorot).toBe(0);
    expect(old?.claim.status).toBe("rejected");
    expect(nu?.events[0].note).toContain("הוגשה מחדש מבקשה");
    expect(old?.events.at(-1)?.note).toBe("הוגשה מחדש בבקשה חדשה");
    // appeal reminder of the old claim is resolved
    expect(await listTasks(ctx, { relatedType: "claim", relatedId: claim.id, status: ["open", "snoozed"] })).toHaveLength(0);

    const links = await getResubmissionLinks(ctx, fresh.id);
    expect(links.from?.id).toBe(claim.id);
    expect((await getResubmissionLinks(ctx, claim.id)).to.map((x) => x.id)).toEqual([fresh.id]);
    expect((await listAuditLog(ctx, { limit: 1000 })).some((l) => l.action === "resubmit" && l.entityId === claim.id)).toBe(true);
    // nothing left to resubmit
    await expect(resubmitClaim(ctx, claim.id)).rejects.toMatchObject({ code: "invalid" });
  });

  it("closed claims need a gap; helper_view and other households are refused", async () => {
    const { claim } = await submittedClaim("RS-2");
    const p = await createPayment(ctx, { receivedOn: "2026-11-01", amountAgorot: 100_000, source: "payslip" });
    await allocatePayment(ctx, p.id, [{ claimId: claim.id, amountAgorot: 100_000 }], T0);
    await transitionClaim(ctx, claim.id, "closed", { gapReason: "rate_cap" });
    const fresh = await resubmitClaim(ctx, claim.id, T0);
    expect(fresh.status).toBe("draft");
    const hv = await addMember(t.db, ctx.householdId, "helper_view");
    await expect(resubmitClaim(hv, claim.id)).rejects.toMatchObject({ code: "forbidden" });
    await expect(resubmitClaim(other, claim.id)).rejects.toMatchObject({ code: "not_found" });
    expect(await getResubmissionLinks(other, claim.id)).toEqual({ from: null, to: [] });
  });
});

describe("addPaymentToClaim", () => {
  it("creates the payment and allocates it to the claim in one step; draft claims roll everything back", async () => {
    const { claim } = await submittedClaim("RS-3");
    const before = (await listPayments(ctx, { limit: 1000 })).length;
    const pay = await addPaymentToClaim(ctx, claim.id, { receivedOn: "2026-11-02", payslipMonth: "2026-11-15", amountAgorot: 50_000, source: "bank_transfer" }, T0);
    expect(pay.payslipMonth).toBe("2026-11-01");
    const c = await getClaim(ctx, claim.id);
    expect(c?.receivedAgorot).toBe(50_000);
    expect(c?.claim.status).toBe("partially_paid");

    const e = await createExpenseWithExpectation(ctx, { familyMemberId: memberId, providerId, entitlementId: entId, serviceDate: "2026-10-07", units: 1, amountPaidAgorot: 10_000, receiptNumber: "RS-4" });
    const draft = await createClaimFromExpenses(ctx, [e.id], { now: T0 });
    await expect(addPaymentToClaim(ctx, draft.id, { receivedOn: "2026-11-02", amountAgorot: 100, source: "payslip" })).rejects.toMatchObject({ code: "invalid" });
    expect((await listPayments(ctx, { limit: 1000 })).length).toBe(before + 1); // the failed attempt left no orphan payment
    await expect(addPaymentToClaim(other, claim.id, { receivedOn: "2026-11-02", amountAgorot: 100, source: "payslip" })).rejects.toMatchObject({ code: "not_found" });
  });
});
