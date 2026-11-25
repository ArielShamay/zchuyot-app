import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { schema } from "@/db";
import type { TenantContext } from "@/lib/tenant";
import { makeHousehold, seedCatalogFixture, setupTestDb, type TestDb } from "@/test/db";
import {
  addPaymentToClaim,
  createFamilyMember,
  createProvider,
  getClaim,
  listExpenses,
  setClaimStatusManual,
  setReceiptStatus,
  submitReceiptsNow,
} from "./index";
import { createExpenseWithExpectation } from "@/server/services/expenses";

let t: TestDb;
let ctx: TenantContext;
let other: TenantContext;
let cat: Awaited<ReturnType<typeof seedCatalogFixture>>;
let childId: string;
let providerId: string;
let n = 0;

beforeAll(async () => {
  t = await setupTestDb();
  ctx = await makeHousehold(t.db);
  other = await makeHousehold(t.db);
  cat = await seedCatalogFixture(t.db);
  childId = (await createFamilyMember(ctx, { name: "שוהם", relation: "child", birthDate: "2016-01-01" })).id;
  providerId = (await createProvider(ctx, { name: "אלי", kind: "therapist", entitlementId: cat.therapy.id })).id;
}, 60_000);
afterAll(async () => {
  await t.close();
});

async function newReceipt(c: TenantContext = ctx, member = childId, provider = providerId) {
  n += 1;
  const r = await createExpenseWithExpectation(c, {
    familyMemberId: member,
    providerId: provider,
    entitlementId: cat.therapy.id,
    serviceDate: "2026-10-05",
    units: 1,
    amountPaidAgorot: 30_000 + n,
    receiptNumber: `M-${n}`,
  });
  return r;
}

const autoPayments = async (claimId: string) =>
  (
    await t.db
      .select({ id: schema.payments.id, amount: schema.payments.amountAgorot })
      .from(schema.paymentAllocations)
      .innerJoin(schema.payments, eq(schema.payments.id, schema.paymentAllocations.paymentId))
      .where(and(eq(schema.paymentAllocations.claimId, claimId), eq(schema.payments.fromStatusChange, true)))
  ).map((r) => r.amount);

describe("expense serial numbers", () => {
  it("numbers receipts 1, 2, 3 per household, independently for each household", async () => {
    const a = await newReceipt();
    const b = await newReceipt();
    expect(b.serial).toBe(a.serial + 1);
    const m = (await createFamilyMember(other, { name: "אחר", relation: "child", birthDate: "2015-01-01" })).id;
    const p = (await createProvider(other, { name: "ספק אחר", kind: "therapist", entitlementId: cat.therapy.id })).id;
    const o = await newReceipt(other, m, p);
    expect(o.serial).toBe(1);
  });
});

describe("manual status changes", () => {
  it("free receipt -> paid: creates a submitted claim and an automatic payment for the requested amount", async () => {
    const e = await newReceipt();
    const { claimId } = await setReceiptStatus(ctx, e.id, "paid");
    expect(claimId).toBeTruthy();
    const c = await getClaim(ctx, claimId!);
    expect(c?.claim.status).toBe("paid");
    expect(c?.claim.submittedAt).not.toBeNull();
    const target = c!.claim.expectedAgorot ?? c!.claim.requestedAgorot;
    expect(c?.receivedAgorot).toBe(target);
    expect(await autoPayments(claimId!)).toEqual([target]);
  });

  it("paid -> submitted removes only the automatic payment; a real payment stays", async () => {
    const e = await newReceipt();
    const claim = await submitReceiptsNow(ctx, [e.id]);
    expect(claim.status).toBe("submitted");
    await addPaymentToClaim(ctx, claim.id, { receivedOn: "2026-11-01", amountAgorot: 1_000, source: "payslip" });
    await setClaimStatusManual(ctx, claim.id, "paid");
    let c = await getClaim(ctx, claim.id);
    expect(c?.claim.status).toBe("paid");
    const target = c!.claim.expectedAgorot ?? c!.claim.requestedAgorot;
    expect(c?.receivedAgorot).toBe(target);
    await setClaimStatusManual(ctx, claim.id, "submitted");
    c = await getClaim(ctx, claim.id);
    expect(c?.claim.status).toBe("submitted");
    expect(c?.receivedAgorot).toBe(1_000);
    expect(await autoPayments(claim.id)).toEqual([]);
  });

  it("any status can be picked (rejected without a note, then back), events keep the real time", async () => {
    const e = await newReceipt();
    const claim = await submitReceiptsNow(ctx, [e.id], { at: new Date("2026-11-20T14:32:00Z") });
    await setClaimStatusManual(ctx, claim.id, "rejected", { at: new Date("2026-11-20T15:00:00Z") });
    await setClaimStatusManual(ctx, claim.id, "approved", { at: new Date("2026-11-21T09:15:00Z") });
    const c = await getClaim(ctx, claim.id);
    expect(c?.claim.status).toBe("approved");
    const last = c!.events.at(-1)!;
    expect(last.toStatus).toBe("approved");
    expect(last.at.toISOString()).toBe("2026-11-21T09:15:00.000Z");
  });

  it("partially paid with an amount records exactly that much", async () => {
    const e = await newReceipt();
    const claim = await submitReceiptsNow(ctx, [e.id]);
    await setClaimStatusManual(ctx, claim.id, "partially_paid", { receivedAgorot: 5_000 });
    const c = await getClaim(ctx, claim.id);
    expect(c?.claim.status).toBe("partially_paid");
    expect(c?.receivedAgorot).toBe(5_000);
  });

  it("receipt back to 'pending' leaves the claim; the emptied claim is deleted", async () => {
    const e = await newReceipt();
    const claim = await submitReceiptsNow(ctx, [e.id]);
    await setReceiptStatus(ctx, e.id, "pending_submission");
    expect(await getClaim(ctx, claim.id)).toBeNull();
    const rows = await listExpenses(ctx, { limit: 500 });
    expect(rows.find((r) => r.id === e.id)?.status).toBe("pending_submission");
    await setReceiptStatus(ctx, e.id, "not_for_submission");
    const again = await listExpenses(ctx, { limit: 500 });
    expect(again.find((r) => r.id === e.id)?.status).toBe("not_for_submission");
  });

  it("is household scoped", async () => {
    const e = await newReceipt();
    await expect(setReceiptStatus(other, e.id, "paid")).rejects.toThrow();
  });
});
