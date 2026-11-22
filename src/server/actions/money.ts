"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { PAYMENT_SOURCES } from "@/db/schema/domain-enums";
import { allocatePayment, createPayment, deletePayment } from "@/server/dal";
import { allocationSchema, resolveAllocations, UnknownEntitlementError } from "./money-allocations";
import { runAction } from "@/server/dal/errors";
import { requireSession } from "@/server/session";

const paymentSchema = z.object({
  receivedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  payslipMonth: z
    .string()
    .regex(/^\d{4}-\d{2}(-\d{2})?$/)
    .nullable()
    .optional(),
  amountAgorot: z.number().int().positive().max(100_000_000_00),
  source: z.enum(PAYMENT_SOURCES),
  description: z.string().trim().max(200).nullable().optional(),
});

/** Manual entry of money that came in (a payslip month is optional). */
export async function createPaymentAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  const parsed = paymentSchema.safeParse(input);
  if (!parsed.success) return fail("כדאי להזין תאריך וסכום גדול מאפס.");
  const session = await requireSession();
  return runAction(async () => {
    const row = await createPayment(session.tenant, {
      receivedOn: parsed.data.receivedOn,
      payslipMonth: parsed.data.payslipMonth ? `${parsed.data.payslipMonth.slice(0, 7)}-01` : null,
      amountAgorot: parsed.data.amountAgorot,
      source: parsed.data.source,
      description: parsed.data.description || null,
    });
    revalidatePath("/money");
    return ok({ id: row.id });
  });
}

const allocateSchema = z.object({ paymentId: z.string().uuid(), allocations: z.array(allocationSchema).max(30) });

/** Replaces the allocations of a payment (sum must not exceed the payment). */
export async function allocatePaymentAction(input: unknown): Promise<ActionResult<{ allocated: number }>> {
  const parsed = allocateSchema.safeParse(input);
  if (!parsed.success) return fail("כדאי לבחור יעד וסכום חיובי לכל שיוך.");
  const session = await requireSession();
  return runAction(async () => {
    let resolved;
    try {
      resolved = await resolveAllocations(parsed.data.allocations);
    } catch (e) {
      if (e instanceof UnknownEntitlementError) return fail("לא מצאנו את המענק שנבחר. אפשר לרענן את הדף ולנסות שוב.");
      throw e;
    }
    const res = await allocatePayment(session.tenant, parsed.data.paymentId, resolved);
    revalidatePath("/money");
    revalidatePath("/claims");
    return ok({ allocated: res.allocations.reduce((s, a) => s + a.amountAgorot, 0) });
  });
}

export async function deletePaymentAction(id: string): Promise<ActionResult<void>> {
  if (!z.string().uuid().safeParse(id).success) return fail("לא מצאנו את התשלום.");
  const session = await requireSession();
  return runAction(async () => {
    await deletePayment(session.tenant, id);
    revalidatePath("/money");
    revalidatePath("/claims");
    return ok();
  });
}
