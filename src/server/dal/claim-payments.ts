import { assertWrite, db, type TenantContext } from "./_shared";
import { allocatePaymentTx, createPaymentTx, type PaymentInput } from "./payments";

/**
 * Records a payment that arrived for ONE claim and allocates all of it to that claim, atomically
 * (claim detail "הוספת תשלום"). The claim must be in a payable status (allocatePaymentTx enforces it and the
 * whole transaction rolls back otherwise); paid / partially_paid is derived by the allocation.
 */
export async function addPaymentToClaim(ctx: TenantContext, claimId: string, input: PaymentInput, now: Date = new Date()) {
  assertWrite(ctx);
  return db.transaction(async (tx) => {
    const payment = await createPaymentTx(tx, ctx, input);
    await allocatePaymentTx(tx, ctx, payment.id, [{ claimId, amountAgorot: payment.amountAgorot }], now);
    return payment;
  });
}
