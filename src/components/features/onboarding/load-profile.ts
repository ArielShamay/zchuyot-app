import { getEligibilityProfile } from "@/server/dal";
import type { TenantContext } from "@/lib/tenant";
import { EMPTY_PROFILE, type ProfileInitial } from "./profile-form";

/** Server-side: the stored profile in the shape the form expects. */
export async function loadProfileInitial(ctx: TenantContext): Promise<ProfileInitial> {
  const p = await getEligibilityProfile(ctx);
  if (!p) return EMPTY_PROFILE;
  return {
    disabilityPercent: p.disabilityPercent,
    special100plus: p.special100plus,
    injuryTypes: p.injuryTypes,
    recognizedAt: p.recognizedAt,
    recognizedBefore1996: p.recognizedBefore1996,
    benefitTypes: p.benefitTypes,
    isSingleParent: p.isSingleParent,
    district: p.district,
  };
}
