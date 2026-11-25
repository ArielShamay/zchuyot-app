"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { BENEFIT_TYPES, INJURY_TYPES } from "@/db/schema/domain-enums";
import { ensureSelfMember, upsertEligibilityProfile } from "@/server/dal";
import { runAction } from "@/server/dal/errors";
import { requireSession } from "@/server/session";

const dateOrNull = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .nullable()
  .optional();

const profileSchema = z.object({
  disabilityPercent: z.number().int().min(0).max(100).nullable().optional(),
  special100plus: z.boolean().optional(),
  injuryTypes: z.array(z.enum(INJURY_TYPES)).optional(),
  recognizedBefore1996: z.boolean().optional(),
  benefitTypes: z.array(z.enum(BENEFIT_TYPES)).optional(),
  // No longer in the form (not used for eligibility). Still accepted for older callers;
  // when omitted they are left out of the update, so stored values stay as they are.
  recognizedAt: dateOrNull,
  isSingleParent: z.boolean().optional(),
  district: z.string().trim().max(80).nullable().optional(),
});
export type ProfileFormValues = z.infer<typeof profileSchema>;

/** Saves the eligibility profile (partial updates allowed) and makes sure the account holder exists as a family member. */
export async function saveProfileAction(input: unknown): Promise<ActionResult<{ saved: true }>> {
  const parsed = profileSchema.safeParse(input);
  if (!parsed.success) return fail("חלק מהפרטים לא נראים תקינים. אפשר לבדוק ולנסות שוב.");
  const session = await requireSession();
  return runAction(async () => {
    await upsertEligibilityProfile(session.tenant, parsed.data);
    await ensureSelfMember(session.tenant, session.user.name || "אני");
    revalidatePath("/rights");
    revalidatePath("/money");
    revalidatePath("/settings/profile");
    return ok({ saved: true as const });
  });
}
