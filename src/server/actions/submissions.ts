"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { createClaimFromExpenses, previewMonthlyBaskets, transitionClaim, updateClaim } from "@/server/dal";
import { notFound, runAction } from "@/server/dal/errors";
import { CLAIM_CHANNEL_LABEL } from "@/components/features/claims/labels";
import { momentForDay } from "@/lib/engines";
import { requireSession } from "@/server/session";

const schema = z.object({
  providerId: z.uuid(),
  entitlementId: z.uuid(),
  month: z.string().regex(/^\d{4}-\d{2}$/),
  on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  channel: z.enum(["personal_area", "email", "mail", "district_clinic", "shikum_me", "other"]),
  modReferenceNumber: z.string().trim().max(60).optional(),
});

/**
 * "הגשתי ✓": builds the claim from the basket's receipts (re-read on the server, never trusted from the client)
 * and moves it to "submitted" (starts the 45-day clock, marks the receipts as in-claim).
 */
export async function markBasketSubmittedAction(input: z.input<typeof schema>): Promise<ActionResult<{ claimId: string }>> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return fail("משהו בפרטים לא תקין. אפשר לבדוק ולנסות שוב.");
  const d = parsed.data;
  const { tenant } = await requireSession();
  return runAction(async () => {
    const baskets = await previewMonthlyBaskets(tenant, { month: d.month });
    const basket = baskets.find((b) => b.providerId === d.providerId && b.entitlementId === d.entitlementId);
    if (!basket) throw notFound("הקבוצה שמחכה להגשה");
    const at = momentForDay(d.on);
    const claim = await createClaimFromExpenses(tenant, basket.expenseIds, { periodLabel: d.month, now: at });
    await updateClaim(tenant, claim.id, { channel: d.channel, modReferenceNumber: d.modReferenceNumber || null });
    await transitionClaim(tenant, claim.id, "submitted", {
      channel: d.channel,
      modReferenceNumber: d.modReferenceNumber || undefined,
      at,
      note: `הוגשה: ${CLAIM_CHANNEL_LABEL[d.channel]}`,
    });
    revalidatePath("/submissions");
    revalidatePath("/claims");
    return ok({ claimId: claim.id });
  });
}
