import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { schema } from "@/db";
import type { TenantContext } from "@/lib/tenant";
import { addMember, makeHousehold, makeUser, seedCatalogFixture, setupTestDb, type TestDb } from "@/test/db";
import * as dal from "@/server/dal";
import { isAllowedPushEndpoint } from "@/server/notify/push-endpoint";
import { sendPush } from "@/server/notify/push";
import { createPaymentFromPayslipLine } from "./payslip-matching";
import { createExpenseWithExpectation } from "./expenses";
import { checkReauth, RECENT_LOGIN_MS, type ReauthDeps } from "./reauth";

let t: TestDb;
let ctx: TenantContext;
let other: TenantContext;
let cat: Awaited<ReturnType<typeof seedCatalogFixture>>;
let member: string;
let provider: string;
const NOW = new Date("2026-11-23T08:00:00Z");

beforeAll(async () => {
  t = await setupTestDb();
  ctx = await makeHousehold(t.db);
  other = await makeHousehold(t.db);
  cat = await seedCatalogFixture(t.db);
  member = (await dal.createFamilyMember(ctx, { name: "דני", relation: "self" })).id;
  provider = (await dal.createProvider(ctx, { name: "מטפלת", kind: "therapist", entitlementId: cat.therapy.id })).id;
}, 60_000);
afterAll(async () => {
  await t.close();
});

const setClaimStatus = (id: string, status: typeof schema.claims.$inferSelect.status) => t.db.update(schema.claims).set({ status }).where(eq(schema.claims.id, id));
const paymentsOfLine = (lineId: string) => t.db.select().from(schema.payments).where(eq(schema.payments.payslipLineId, lineId));

async function lineOf(month: string, amount = 50_000) {
  const { lines } = await dal.savePayslip(ctx, { month, lines: [{ code: "008", label: "החזר", currentAgorot: amount }] });
  return lines[0];
}

describe("H1: payslip line -> payment is atomic and idempotent", () => {
  it("a retry / double call creates one payment and fails with a conflict", async () => {
    const line = await lineOf("2026-01-01");
    const p = await createPaymentFromPayslipLine(ctx, line.id, [], NOW);
    expect(p.amountAgorot).toBe(50_000);
    await expect(createPaymentFromPayslipLine(ctx, line.id, [], NOW)).rejects.toMatchObject({ code: "conflict" });
    expect(await paymentsOfLine(line.id)).toHaveLength(1);
  });

  it("two concurrent calls: exactly one wins", async () => {
    const line = await lineOf("2026-02-01");
    const res = await Promise.allSettled([createPaymentFromPayslipLine(ctx, line.id, [], NOW), createPaymentFromPayslipLine(ctx, line.id, [], NOW)]);
    expect(res.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await paymentsOfLine(line.id)).toHaveLength(1);
  });

  it("rolls everything back when the allocation fails (no payment, line still unmatched)", async () => {
    const line = await lineOf("2026-03-01");
    await expect(createPaymentFromPayslipLine(ctx, line.id, [{ claimId: crypto.randomUUID(), amountAgorot: 100 }], NOW)).rejects.toMatchObject({ code: "not_found" });
    expect(await paymentsOfLine(line.id)).toHaveLength(0);
    expect((await dal.getPayslipLine(ctx, line.id))!.matched).toBe(false);
    await createPaymentFromPayslipLine(ctx, line.id, [], NOW); // a clean retry works
    expect(await paymentsOfLine(line.id)).toHaveLength(1);
  });

  it("the unique index blocks a second payment for the same line even via the DAL directly", async () => {
    const line = await lineOf("2026-04-01");
    await dal.createPayment(ctx, { receivedOn: "2026-04-30", amountAgorot: 10, payslipLineId: line.id });
    await expect(dal.createPayment(ctx, { receivedOn: "2026-04-30", amountAgorot: 10, payslipLineId: line.id })).rejects.toBeTruthy();
    expect(await paymentsOfLine(line.id)).toHaveLength(1);
  });

  it("a foreign household's line is not found", async () => {
    const line = await lineOf("2026-05-01");
    await expect(createPaymentFromPayslipLine(other, line.id, [], NOW)).rejects.toMatchObject({ code: "not_found" });
    expect((await dal.getPayslipLine(ctx, line.id))!.matched).toBe(false);
  });
});

describe("M1: re-saving a payslip with linked payments", () => {
  it("is refused with a conflict; without linked payments it still replaces the lines", async () => {
    const line = await lineOf("2026-06-01");
    const again = await dal.savePayslip(ctx, { month: "2026-06-01", lines: [{ label: "החלפה", currentAgorot: 1 }] });
    expect(again.lines).toHaveLength(1);
    const line2 = again.lines[0];
    expect(line2.id).not.toBe(line.id);
    await createPaymentFromPayslipLine(ctx, line2.id, [], NOW);
    await expect(dal.savePayslip(ctx, { month: "2026-06-01", lines: [{ label: "עוד החלפה", currentAgorot: 2 }] })).rejects.toMatchObject({ code: "conflict" });
    expect(await dal.getPayslipLine(ctx, line2.id)).toBeTruthy(); // untouched
    // metadata-only save (no lines) is still allowed
    await expect(dal.savePayslip(ctx, { month: "2026-06-01", totalAgorot: 5 })).resolves.toBeTruthy();
  });
});

describe("M3: push endpoint allowlist (SSRF)", () => {
  it("accepts only https URLs on known push services", () => {
    for (const good of [
      "https://fcm.googleapis.com/fcm/send/abc",
      "https://web.push.apple.com/QL3x",
      "https://wns2-par02p.notify.windows.com/?token=x",
      "https://updates.push.services.mozilla.com/wpush/v2/abc",
      "https://foo.push.services.mozilla.com/x",
    ])
      expect(isAllowedPushEndpoint(good), good).toBe(true);
    for (const bad of [
      "http://fcm.googleapis.com/x",
      "https://169.254.169.254/latest/meta-data",
      "https://localhost/x",
      "https://evil.example.com/fcm.googleapis.com",
      "https://fcm.googleapis.com.evil.com/x",
      "https://web.push.apple.com.evil.com/x",
      "https://push.apple.com/x",
      "https://user:pw@fcm.googleapis.com/x",
      "https://fcm.googleapis.com:8443/x",
      "ftp://fcm.googleapis.com/x",
      "not a url",
    ])
      expect(isAllowedPushEndpoint(bad), bad).toBe(false);
  });

  it("sendPush refuses a disallowed endpoint without calling the sender and flags it for cleanup", async () => {
    let called = false;
    const res = await sendPush({ endpoint: "https://169.254.169.254/x", p256dh: "k", auth: "a" }, { kind: "k", title: "t", body: "b" }, { send: async () => void (called = true) });
    expect(called).toBe(false);
    expect(res).toMatchObject({ ok: false, reason: "invalid_endpoint", expired: true });
  });
});

describe("L2: polymorphic references must belong to the household", () => {
  it("linkDocument / createDocumentRecord / createTask reject a foreign entity", async () => {
    const foreign = await dal.createClaim(other, {});
    const own = await dal.createClaim(ctx, {});
    const doc = await dal.createDocumentRecord(ctx, { kind: "other", storageKey: "k/l2", mime: "image/png", sha256: "d".repeat(64), size: 1 });
    await expect(dal.linkDocument(ctx, doc.id, "claim", foreign.id)).rejects.toMatchObject({ code: "not_found" });
    await expect(dal.createDocumentRecord(ctx, { kind: "other", storageKey: "k/l2b", mime: "image/png", sha256: "e".repeat(64), entityType: "claim", entityId: foreign.id })).rejects.toMatchObject({ code: "not_found" });
    await expect(dal.createTask(ctx, { title: "x", relatedType: "claim", relatedId: foreign.id })).rejects.toMatchObject({ code: "not_found" });
    expect((await dal.linkDocument(ctx, doc.id, "claim", own.id)).entityId).toBe(own.id);
    expect((await dal.createTask(ctx, { title: "x", relatedType: "claim", relatedId: own.id })).relatedId).toBe(own.id);
    // unknown / global types are not checked
    expect((await dal.createTask(ctx, { title: "y", relatedType: "entitlement", relatedId: crypto.randomUUID() })).title).toBe("y");
  });

  it("isStorageKeyInUse looks up by key inside the household", async () => {
    await dal.createDocumentRecord(ctx, { kind: "other", storageKey: "k/in-use", mime: "image/png", sha256: "f".repeat(64), size: 1 });
    expect(await dal.isStorageKeyInUse(ctx, "k/in-use")).toBe(true);
    expect(await dal.isStorageKeyInUse(other, "k/in-use")).toBe(false);
    expect(await dal.isStorageKeyInUse(ctx, "k/none")).toBe(false);
  });
});

describe("L3 + L4: allocations", () => {
  it("only payable claim statuses can receive money", async () => {
    const payment = await dal.createPayment(ctx, { receivedOn: "2026-07-31", amountAgorot: 1000 });
    const claim = await dal.createClaim(ctx, {});
    for (const status of ["draft", "ready", "rejected", "closed"] as const) {
      await setClaimStatus(claim.id, status);
      await expect(dal.allocatePayment(ctx, payment.id, [{ claimId: claim.id, amountAgorot: 100 }]), status).rejects.toMatchObject({ code: "invalid" });
    }
    for (const status of ["submitted", "in_review", "approved", "needs_completion", "appealed"] as const) {
      await setClaimStatus(claim.id, status);
      await expect(dal.allocatePayment(ctx, payment.id, [{ claimId: claim.id, amountAgorot: 100 }]), status).resolves.toBeTruthy();
    }
    // an allocation that already exists on a (now closed) claim may be kept when re-saving
    await setClaimStatus(claim.id, "closed");
    await expect(dal.allocatePayment(ctx, payment.id, [{ claimId: claim.id, amountAgorot: 100 }])).resolves.toBeTruthy();
  });

  it("concurrent updatePayment (lower amount) and allocatePayment never leave allocated > amount", async () => {
    for (let i = 0; i < 5; i++) {
      const payment = await dal.createPayment(ctx, { receivedOn: "2026-08-31", amountAgorot: 1000 });
      const claim = await dal.createClaim(ctx, {});
      await setClaimStatus(claim.id, "submitted");
      await Promise.allSettled([dal.updatePayment(ctx, payment.id, { amountAgorot: 400 }), dal.allocatePayment(ctx, payment.id, [{ claimId: claim.id, amountAgorot: 900 }])]);
      const p = (await dal.getPayment(ctx, payment.id))!;
      expect(p.allocatedAgorot).toBeLessThanOrEqual(p.payment.amountAgorot);
    }
  });
});

describe("L5: acceptInvitation is single-use even when concurrent", () => {
  it("two simultaneous accepts: one membership, one conflict", async () => {
    const u = await makeUser(t.db);
    const { token } = await dal.createInvitation(ctx, { email: u.email, role: "helper_view" });
    const res = await Promise.allSettled([dal.acceptInvitation(u, token), dal.acceptInvitation(u, token)]);
    expect(res.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const ms = await t.db.select().from(schema.memberships).where(and(eq(schema.memberships.userId, u.id), eq(schema.memberships.householdId, ctx.householdId)));
    expect(ms).toHaveLength(1);
    await expect(dal.acceptInvitation(u, token)).rejects.toMatchObject({ code: "conflict" });
  });
});

describe("L7: rejected claims release their expenses", () => {
  it("rejection marks the expenses rejected (not counted); appeal restores them", async () => {
    const e = await createExpenseWithExpectation(ctx, { familyMemberId: member, providerId: provider, entitlementId: cat.therapy.id, serviceDate: "2026-02-10", units: 2, amountPaidAgorot: 80_000, receiptNumber: "L7-1" });
    const c = await dal.createClaimFromExpenses(ctx, [e.id], { now: new Date("2026-02-15T10:00:00Z") });
    for (const to of ["ready", "submitted", "in_review"] as const) await dal.transitionClaim(ctx, c.id, to, { at: new Date("2026-02-16T10:00:00Z") });
    const statusOf = async () => (await dal.getExpense(ctx, e.id))!.status;
    expect(await statusOf()).toBe("in_claim");
    await dal.transitionClaim(ctx, c.id, "rejected", { note: "חסר מסמך", at: new Date("2026-02-20T10:00:00Z") });
    expect(await statusOf()).toBe("rejected");
    await dal.transitionClaim(ctx, c.id, "appealed", { note: "השגה", at: new Date("2026-02-25T10:00:00Z") });
    expect(await statusOf()).toBe("in_claim");
  });
});

describe("L8: re-authentication decision", () => {
  const deps = (hash: string | null): ReauthDeps => ({
    getPasswordHash: async () => hash,
    verifyPassword: async (h, p) => h === `hash:${p}`,
    checkOtp: async (_e, otp) => otp === "123456",
  });
  const user = { id: "u", email: "u@example.com" };
  it("password users need the right password", async () => {
    expect(await checkReauth(deps("hash:pw"), user, {})).toEqual({ ok: false, reason: "password_required" });
    expect(await checkReauth(deps("hash:pw"), user, { password: "no" })).toEqual({ ok: false, reason: "wrong_password" });
    expect(await checkReauth(deps("hash:pw"), user, { password: "pw", otp: "123456" })).toEqual({ ok: true });
    // an OTP alone never replaces the password
    expect(await checkReauth(deps("hash:pw"), user, { otp: "123456" })).toEqual({ ok: false, reason: "password_required" });
  });
  it("passwordless users need a fresh e-mail code", async () => {
    expect(await checkReauth(deps(null), user, {})).toEqual({ ok: false, reason: "otp_required" });
    expect(await checkReauth(deps(null), user, { otp: "000000" })).toEqual({ ok: false, reason: "wrong_otp" });
    expect(await checkReauth(deps(null), user, { otp: " 123456 " })).toEqual({ ok: true });
  });
  it("Google-only: passwordless users need a sign-in from the last few minutes (no e-mail codes)", async () => {
    const now = Date.parse("2026-11-24T10:00:00Z");
    const ago = (ms: number) => ({ googleOnly: true, now, sessionCreatedAt: new Date(now - ms) });
    expect(await checkReauth(deps(null), user, {}, ago(60_000))).toEqual({ ok: true });
    expect(await checkReauth(deps(null), user, {}, ago(RECENT_LOGIN_MS + 1))).toEqual({ ok: false, reason: "recent_login_required" });
    expect(await checkReauth(deps(null), user, {}, { googleOnly: true, now })).toEqual({ ok: false, reason: "recent_login_required" });
    // a valid e-mail code does not replace the fresh sign-in in this mode
    expect(await checkReauth(deps(null), user, { otp: "123456" }, ago(RECENT_LOGIN_MS * 3))).toEqual({ ok: false, reason: "recent_login_required" });
    // users who still have a password keep using it
    expect(await checkReauth(deps("hash:pw"), user, {}, ago(1000))).toEqual({ ok: false, reason: "password_required" });
  });
});

describe("helper_view cannot use the new write paths", () => {
  it("createPaymentFromPayslipLine is forbidden for a read-only helper", async () => {
    const hv = await addMember(t.db, ctx.householdId, "helper_view");
    const line = await lineOf("2026-09-01");
    await expect(createPaymentFromPayslipLine(hv, line.id, [], NOW)).rejects.toMatchObject({ code: "forbidden" });
  });
});
