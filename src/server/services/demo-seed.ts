import { and, eq, inArray } from "drizzle-orm";
import { addDays, addMonths, firstOfMonth, monthKey, todayIso, type ClaimStatus } from "@/lib/engines";
import { db, schema, type TenantContext } from "@/server/dal/_shared";
import { createApproval, createProvider } from "@/server/dal/providers";
import { createFamilyMember, upsertEligibilityProfile } from "@/server/dal/profile";
import { allocatePayment, createPayment } from "@/server/dal/payments";
import { createClaimFromExpenses, getClaim, transitionClaim } from "@/server/dal/claims";
import { createExpense } from "@/server/dal/expenses";
import { createInquiry } from "@/server/dal/inquiries";
import { createTask } from "@/server/dal/tasks";
import { savePayslip } from "@/server/dal/payslips";
import { recomputeExpectedRefunds } from "./expectations";
import { createPaymentFromPayslipLine } from "./payslip-matching";
import { runDailyJobs } from "./jobs";

export const DEMO_HOUSEHOLD_NAME = "משפחת כהן (דמו)";

/**
 * Fictional demo household (names, receipts and amounts are invented; expected refunds come from the engine and the
 * official catalog, so they are "unknown" when the catalog has no matching rate). Idempotent: does nothing when the
 * household already holds demo providers.
 */
export async function seedDemoHousehold(ctx: TenantContext, now: Date = new Date()): Promise<{ seeded: boolean }> {
  const existing = await db.select({ id: schema.providers.id }).from(schema.providers).where(eq(schema.providers.householdId, ctx.householdId)).limit(1);
  if (existing.length > 0) return { seeded: false };
  await db.update(schema.households).set({ name: DEMO_HOUSEHOLD_NAME }).where(eq(schema.households.id, ctx.householdId));

  // ---- entitlements from the official catalog (fallback: a draft placeholder with no rates -> "unknown") ----
  const pick = async (codes: string[]) => {
    const rows = await db.select().from(schema.entitlements).where(and(inArray(schema.entitlements.code, codes), eq(schema.entitlements.status, "published")));
    if (rows[0]) return rows[0];
    const any = await db.select().from(schema.entitlements).where(and(eq(schema.entitlements.paymentModel, "claim_refund"), eq(schema.entitlements.status, "published"))).limit(1);
    if (any[0]) return any[0];
    const [ph] = await db
      .insert(schema.entitlements)
      .values({ code: "demo-generic-claim", nameHe: "החזר כללי (דמו)", area: "process", paymentModel: "claim_refund", status: "draft" })
      .onConflictDoUpdate({ target: schema.entitlements.code, set: { updatedAt: new Date() } })
      .returning();
    return ph;
  };
  const entTherapy = await pick(["medical-specialist-private-refund"]);
  const entAfter = await pick(["children-afterschool-grades-1-4"]);
  const entCamp = await pick(["children-summer-camp"]);

  // ---- profile + family ----
  await upsertEligibilityProfile(ctx, {
    disabilityPercent: 40,
    special100plus: false,
    injuryTypes: ["ptsd"],
    benefitTypes: ["tagmul"],
    recognizedAt: "2019-03-01",
    recognizedBefore1996: false,
    district: "מחוז המרכז",
    notes: "משק בית דמו בדיוני",
  });
  const self = await createFamilyMember(ctx, { name: "דני כהן", relation: "self", birthDate: "1986-04-12" });
  await createFamilyMember(ctx, { name: "מיכל כהן", relation: "spouse", birthDate: "1988-09-03" });
  const bigKid = await createFamilyMember(ctx, { name: "אורי כהן", relation: "child", birthDate: addMonths(todayIso(now), -12 * 13 + 1) });
  const midKid = await createFamilyMember(ctx, { name: "נועה כהן", relation: "child", birthDate: "2018-05-10" });
  await createFamilyMember(ctx, { name: "תמר כהן", relation: "child", birthDate: "2021-09-02" });

  // ---- providers (fictional) + approvals ----
  const therapist = await createProvider(ctx, { name: "קליניקת אורן לוי (דמו)", kind: "therapist", subcategory: null, entitlementId: entTherapy.id, chargesVat: false, phone: "050-0000001", businessNumber: "000000001" });
  const afterschool = await createProvider(ctx, { name: "צהרון הדקל (דמו)", kind: "afterschool", entitlementId: entAfter.id, phone: "050-0000002" });
  const camp = await createProvider(ctx, { name: "קייטנת הים (דמו)", kind: "camp", entitlementId: entCamp.id });
  const today = todayIso(now);
  await createApproval(ctx, { entitlementId: entTherapy.id, providerId: therapist.id, familyMemberId: self.id, approvalNumber: "דמו-1001", issuedAt: addMonths(today, -8), validUntil: addDays(today, 20), quotaUnits: 40 });
  await createApproval(ctx, { entitlementId: entAfter.id, providerId: afterschool.id, familyMemberId: midKid.id, approvalNumber: "דמו-1002", issuedAt: addMonths(today, -6), validUntil: addMonths(today, 6), quotaUnits: null });

  // ---- ~25 expenses over the last 14 months ----
  const monthStart = (back: number) => firstOfMonth(addMonths(today, -back));
  const expenseIds: Record<string, string[]> = { therapist: [], afterschool: [], camp: [] };
  for (let i = 0; i < 14; i++) {
    const m = monthStart(13 - i);
    const e = await createExpense(ctx, { familyMemberId: self.id, providerId: therapist.id, entitlementId: entTherapy.id, serviceDate: addDays(m, 9), units: 2, amountPaidAgorot: 220_000, receiptNumber: `דמו-ת-${i + 1}` });
    expenseIds.therapist.push(e.id);
  }
  for (let i = 0; i < 8; i++) {
    const m = monthStart(7 - i);
    const e = await createExpense(ctx, { familyMemberId: midKid.id, providerId: afterschool.id, entitlementId: entAfter.id, serviceDate: addDays(m, 4), periodFrom: m, periodTo: addDays(addMonths(m, 1), -1), units: 1, amountPaidAgorot: 55_000, receiptNumber: `דמו-צ-${i + 1}` });
    expenseIds.afterschool.push(e.id);
  }
  for (let i = 0; i < 3; i++) {
    const e = await createExpense(ctx, { familyMemberId: i === 2 ? bigKid.id : midKid.id, providerId: camp.id, entitlementId: entCamp.id, serviceDate: addDays(monthStart(5 - i), 14), units: 1, amountPaidAgorot: 200_000, receiptNumber: `דמו-ק-${i + 1}` });
    expenseIds.camp.push(e.id);
  }
  await recomputeExpectedRefunds(ctx);

  // ---- claims in every status ----
  const at = (monthsBack: number, extraDays = 0) => {
    const d = new Date(`${addDays(monthStart(monthsBack), 5 + extraDays)}T09:00:00Z`);
    return d.getTime() > now.getTime() ? new Date(now.getTime() - 86_400_000) : d;
  };
  const claimFor = async (expenseId: string, label: string) => (await createClaimFromExpenses(ctx, [expenseId], { periodLabel: label, now: at(0) })).id;
  const walk = async (claimId: string, path: ClaimStatus[], when: Date) => {
    let step = 0;
    for (const to of path) {
      step += 1;
      await transitionClaim(ctx, claimId, to, {
        at: new Date(when.getTime() + step * 86_400_000 > now.getTime() ? when.getTime() : when.getTime() + step * 86_400_000),
        note: to === "rejected" ? "המסמך לא התקבל באגף (דמו)" : undefined,
        channel: to === "submitted" ? "personal_area" : undefined,
        modReferenceNumber: to === "submitted" ? `8${Math.floor(1000000 + Math.random() * 8999999)}` : undefined,
      });
    }
  };
  const toApproved: ClaimStatus[] = ["ready", "submitted", "in_review", "approved"];
  const target = (c: Awaited<ReturnType<typeof getClaim>>) => c?.claim.expectedAgorot ?? Math.round((c?.claim.requestedAgorot ?? 0) * 0.6);

  const th = expenseIds.therapist;
  const claims: Record<string, string> = {};
  const labels = (idx: number) => monthKey(monthStart(13 - idx));
  const defs: [string, number][] = [["closed", 0], ["paid1", 1], ["paid2", 2], ["partial", 3], ["appealed", 4], ["rejected", 5], ["approved", 6], ["in_review", 7], ["needs_completion", 8], ["submitted", 9], ["ready", 10], ["draft", 11]];
  for (const [key, idx] of defs) claims[key] = await claimFor(th[idx], labels(idx));

  await walk(claims.closed, toApproved, at(13));
  await walk(claims.paid1, toApproved, at(12));
  await walk(claims.paid2, toApproved, at(11));
  await walk(claims.partial, toApproved, at(10));
  await walk(claims.appealed, ["ready", "submitted", "in_review", "rejected", "appealed"], at(9));
  await walk(claims.rejected, ["ready", "submitted", "in_review", "rejected"], at(8));
  await walk(claims.approved, toApproved, at(7));
  await walk(claims.in_review, ["ready", "submitted", "in_review"], at(6));
  await walk(claims.needs_completion, ["ready", "submitted", "in_review", "needs_completion"], at(5));
  await walk(claims.submitted, ["ready", "submitted"], at(4));
  await walk(claims.ready, ["ready"], at(3));

  // two oldest afterschool months as paid claims
  const af1 = await claimFor(expenseIds.afterschool[0], monthKey(monthStart(7)));
  const af2 = await claimFor(expenseIds.afterschool[1], monthKey(monthStart(6)));
  await walk(af1, toApproved, at(7));
  await walk(af2, toApproved, at(6));

  // ---- payslip (3 months ago) with a split payment covering two claims, plus an unidentified line ----
  const payMonth = monthStart(3);
  const [c1, c2, cPartial, cClosed, cAf1] = await Promise.all([claims.paid1, claims.paid2, claims.partial, claims.closed, af1].map((id) => getClaim(ctx, id)));
  const splitTotal = target(c1) + target(c2);
  const { lines } = await savePayslip(ctx, {
    month: payMonth,
    parsed: true,
    lines: [
      { code: "008", label: "החזר הוצאות (דמו)", currentAgorot: splitTotal },
      { code: "015", label: "תוספת לא מזוהה (דמו)", currentAgorot: 31_000 },
    ],
  });
  await createPaymentFromPayslipLine(ctx, lines[0].id, [{ claimId: claims.paid1, amountAgorot: target(c1) }, { claimId: claims.paid2, amountAgorot: target(c2) }], now);

  const pay = async (claimId: string, amount: number, monthsBack: number, source: "payslip" | "bank_transfer" = "payslip") => {
    const p = await createPayment(ctx, { receivedOn: addDays(monthStart(monthsBack), 27), payslipMonth: monthStart(monthsBack), amountAgorot: amount, source, description: "החזר הוצאות (דמו)" });
    await allocatePayment(ctx, p.id, [{ claimId, amountAgorot: amount }], now);
  };
  await pay(claims.partial, Math.round(target(cPartial) * 0.6), 2);
  await pay(claims.closed, Math.round(target(cClosed) * 0.85), 8);
  await transitionClaim(ctx, claims.closed, "closed", { gapReason: "rate_cap", gapNote: "השתתפות עצמית מעבר לתקרת התעריף", at: at(7) });
  await pay(af1, target(cAf1), 6, "bank_transfer");
  await pay(af2, target(await getClaim(ctx, af2)), 5, "bank_transfer");

  // ---- inquiries + tasks ----
  await createInquiry(ctx, { claimId: claims.partial, topic: "בירור יתרה בבקשה ששולמה חלקית", channel: "phone", contactName: "נציגת מוקד (דמו)", summary: "הובטח שיחזרו אליי תוך שבוע", followUpOn: addDays(today, 5) });
  await createInquiry(ctx, { claimId: claims.needs_completion, topic: "איזה מסמך חסר", channel: "personal_area", contactName: null, summary: "נשלחה הודעה באזור האישי" });
  await createTask(ctx, { title: "לבקש מהספק קבלה מסודרת", dueOn: addDays(today, 2), priority: "normal" });
  await createTask(ctx, { title: "לצלם את אישור ההתחייבות החדש", dueOn: addDays(today, 10), priority: "low" });
  await createTask(ctx, { title: "לתאם שיחה עם קצין השיקום", dueOn: addDays(today, -1), priority: "high" });

  // notifications + system tasks for the demo household
  await runDailyJobs(now, { householdIds: [ctx.householdId] });
  return { seeded: true };
}
