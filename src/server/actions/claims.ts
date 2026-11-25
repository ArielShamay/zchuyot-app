"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { PAYMENT_SOURCES } from "@/db/schema/domain-enums";
import {
  addExpensesToClaim,
  addPaymentToClaim,
  deleteClaim,
  removeExpenseFromClaim,
  resubmitClaim,
  setClaimStatusManual,
  setReceiptStatus,
  transitionClaim,
  updateClaim,
} from "@/server/dal";
import { runAction } from "@/server/dal/errors";
import { momentForDay } from "@/lib/engines";
import { recomputeExpectedRefunds } from "@/server/services/expectations";
import { requireSession } from "@/server/session";

const CLAIM_STATUS = [
  "draft",
  "ready",
  "submitted",
  "in_review",
  "needs_completion",
  "approved",
  "partially_paid",
  "paid",
  "closed",
  "rejected",
  "appealed",
] as const;
const CHANNELS = ["personal_area", "email", "mail", "district_clinic", "shikum_me", "other"] as const;
const GAP_REASONS = ["rate_cap", "annual_cap", "over_quota", "in_transit", "missing_document", "wrong_classification", "unknown"] as const;
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const BAD_INPUT = "משהו בפרטים לא תקין. אפשר לבדוק ולנסות שוב.";

function refresh(id: string) {
  revalidatePath("/claims");
  revalidatePath(`/claims/${id}`);
  revalidatePath("/submissions");
  revalidatePath("/tasks");
}

const transitionSchema = z.object({
  claimId: z.uuid(),
  to: z.enum(CLAIM_STATUS),
  note: z.string().trim().max(1000).optional(),
  gapReason: z.enum(GAP_REASONS).optional(),
  gapNote: z.string().trim().max(1000).optional(),
  channel: z.enum(CHANNELS).optional(),
  modReferenceNumber: z.string().trim().max(60).optional(),
  /** ISO date the status change happened (e.g. the submission date). */
  on: isoDate.optional(),
  /** needs_completion: what the Ministry asked for; also becomes a task. */
  missing: z.string().trim().max(500).optional(),
});

/** Moves a claim through the state machine (all guards are enforced by the DAL). */
export async function transitionClaimAction(input: z.input<typeof transitionSchema>): Promise<ActionResult<{ status: string }>> {
  const parsed = transitionSchema.safeParse(input);
  if (!parsed.success) return fail(BAD_INPUT);
  const d = parsed.data;
  const { tenant } = await requireSession();
  return runAction(async () => {
    const note = d.to === "needs_completion" ? d.missing || d.note : d.note;
    const row = await transitionClaim(tenant, d.claimId, d.to, {
      note: note || null,
      gapReason: d.gapReason,
      gapNote: d.gapNote || undefined,
      channel: d.channel,
      modReferenceNumber: d.modReferenceNumber || undefined,
      at: d.on ? momentForDay(d.on) : undefined,
    });
    // Rejected claims release their expenses from annual caps / quotas (and an appeal takes them back).
    if (d.to === "rejected" || d.to === "appealed" || d.to === "submitted") await recomputeExpectedRefunds(tenant);
    refresh(d.claimId);
    return ok({ status: row.status });
  });
}

const detailsSchema = z.object({
  claimId: z.uuid(),
  channel: z.enum(CHANNELS).nullable(),
  modReferenceNumber: z.string().trim().max(60),
});

/** Edit submission channel / MOD reference number. */
export async function updateClaimDetailsAction(input: z.input<typeof detailsSchema>): Promise<ActionResult> {
  const parsed = detailsSchema.safeParse(input);
  if (!parsed.success) return fail(BAD_INPUT);
  const d = parsed.data;
  const { tenant } = await requireSession();
  return runAction(async () => {
    await updateClaim(tenant, d.claimId, { channel: d.channel, modReferenceNumber: d.modReferenceNumber || null });
    refresh(d.claimId);
    return ok();
  });
}

const expenseSchema = z.object({ claimId: z.uuid(), expenseId: z.uuid() });

export async function addExpenseToClaimAction(input: z.input<typeof expenseSchema>): Promise<ActionResult> {
  const parsed = expenseSchema.safeParse(input);
  if (!parsed.success) return fail(BAD_INPUT);
  const { tenant } = await requireSession();
  return runAction(async () => {
    await addExpensesToClaim(tenant, parsed.data.claimId, [parsed.data.expenseId]);
    refresh(parsed.data.claimId);
    return ok();
  });
}

export async function removeExpenseFromClaimAction(input: z.input<typeof expenseSchema>): Promise<ActionResult> {
  const parsed = expenseSchema.safeParse(input);
  if (!parsed.success) return fail(BAD_INPUT);
  const { tenant } = await requireSession();
  return runAction(async () => {
    await removeExpenseFromClaim(tenant, parsed.data.claimId, parsed.data.expenseId);
    refresh(parsed.data.claimId);
    return ok();
  });
}

/** Only draft / ready claims; their receipts return to the monthly basket. */
export async function deleteClaimAction(input: { claimId: string }): Promise<ActionResult> {
  const parsed = z.object({ claimId: z.uuid() }).safeParse(input);
  if (!parsed.success) return fail(BAD_INPUT);
  const { tenant } = await requireSession();
  return runAction(async () => {
    await deleteClaim(tenant, parsed.data.claimId);
    refresh(parsed.data.claimId);
    return ok();
  });
}

const claimPaymentSchema = z.object({
  claimId: z.uuid(),
  receivedOn: isoDate,
  payslipMonth: z.string().regex(/^\d{4}-\d{2}(-\d{2})?$/).nullable().optional(),
  amountAgorot: z.number().int().positive().max(100_000_000_00),
  source: z.enum(PAYMENT_SOURCES),
});

/** "הוספת תשלום" on a claim: records the money and allocates all of it to this claim in one step. */
export async function addClaimPaymentAction(input: unknown): Promise<ActionResult<{ status: string }>> {
  const parsed = claimPaymentSchema.safeParse(input);
  if (!parsed.success) return fail("כדאי להזין תאריך וסכום גדול מאפס.");
  const d = parsed.data;
  const { tenant } = await requireSession();
  return runAction(async () => {
    await addPaymentToClaim(tenant, d.claimId, {
      receivedOn: d.receivedOn,
      payslipMonth: d.payslipMonth ? `${d.payslipMonth.slice(0, 7)}-01` : null,
      amountAgorot: d.amountAgorot,
      source: d.source,
    });
    refresh(d.claimId);
    revalidatePath("/money");
    return ok({ status: "ok" });
  });
}

const manualSchema = z.object({
  to: z.enum(CLAIM_STATUS),
  note: z.string().trim().max(1000).optional(),
  /** partially_paid: total received so far, in agorot. */
  receivedAgorot: z.number().int().min(0).max(100_000_000_00).optional(),
});

function refreshAfterStatus(claimId: string | null) {
  if (claimId) refresh(claimId);
  else {
    revalidatePath("/claims");
    revalidatePath("/submissions");
  }
  revalidatePath("/receipts");
  revalidatePath("/money");
  revalidatePath("/");
}

/** Click the status, pick any other one: no transition table, side effects still apply. */
export async function setClaimStatusAction(input: { claimId: string } & z.input<typeof manualSchema>): Promise<ActionResult<{ status: string }>> {
  const parsed = manualSchema.extend({ claimId: z.uuid() }).safeParse(input);
  if (!parsed.success) return fail(BAD_INPUT);
  const d = parsed.data;
  const { tenant } = await requireSession();
  return runAction(async () => {
    const row = await setClaimStatusManual(tenant, d.claimId, d.to, { note: d.note || null, receivedAgorot: d.receivedAgorot ?? null });
    if (d.to === "rejected" || d.to === "appealed" || d.to === "submitted") await recomputeExpectedRefunds(tenant);
    refreshAfterStatus(d.claimId);
    return ok({ status: row.status });
  });
}

const RECEIPT_TARGETS = [...CLAIM_STATUS, "pending_submission", "not_for_submission"] as const;

/** Status of one receipt (see setReceiptStatus in the DAL for what each choice does). */
export async function setReceiptStatusAction(input: {
  expenseId: string;
  to: (typeof RECEIPT_TARGETS)[number];
  note?: string;
  receivedAgorot?: number;
}): Promise<ActionResult<{ claimId: string | null }>> {
  const parsed = manualSchema.omit({ to: true }).extend({ expenseId: z.uuid(), to: z.enum(RECEIPT_TARGETS) }).safeParse(input);
  if (!parsed.success) return fail(BAD_INPUT);
  const d = parsed.data;
  const { tenant } = await requireSession();
  return runAction(async () => {
    const res = await setReceiptStatus(tenant, d.expenseId, d.to, { note: d.note || null, receivedAgorot: d.receivedAgorot ?? null });
    await recomputeExpectedRefunds(tenant);
    refreshAfterStatus(res.claimId);
    revalidatePath(`/receipts/${d.expenseId}`);
    return ok(res);
  });
}

/** "הגשה מחדש": a new draft claim that takes over the receipts of a rejected / closed-with-gap claim. */
export async function resubmitClaimAction(input: { claimId: string }): Promise<ActionResult<{ id: string }>> {
  const parsed = z.object({ claimId: z.uuid() }).safeParse(input);
  if (!parsed.success) return fail(BAD_INPUT);
  const { tenant } = await requireSession();
  return runAction(async () => {
    const fresh = await resubmitClaim(tenant, parsed.data.claimId);
    await recomputeExpectedRefunds(tenant);
    refresh(parsed.data.claimId);
    refresh(fresh.id);
    revalidatePath("/money");
    return ok({ id: fresh.id });
  });
}
