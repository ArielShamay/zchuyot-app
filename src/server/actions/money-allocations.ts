import { z } from "zod";
import { getEntitlementByCode } from "@/server/dal";

/** Shared (non-action) helpers for money.ts and payslips.ts. */
export const allocationSchema = z
  .object({
    claimId: z.string().uuid().optional(),
    /** Catalog code of an automatic grant (resolved to the entitlement id on the server). */
    entitlementCode: z.string().min(1).max(200).optional(),
    amountAgorot: z.number().int().positive(),
  })
  .refine((a) => Boolean(a.claimId) !== Boolean(a.entitlementCode), { message: "target" });
export type AllocationFormInput = z.infer<typeof allocationSchema>;

export class UnknownEntitlementError extends Error {}

export async function resolveAllocations(items: AllocationFormInput[]) {
  const out: { claimId?: string; entitlementId?: string; amountAgorot: number }[] = [];
  for (const a of items) {
    if (a.claimId) out.push({ claimId: a.claimId, amountAgorot: a.amountAgorot });
    else {
      const ent = await getEntitlementByCode(a.entitlementCode as string);
      if (!ent) throw new UnknownEntitlementError("entitlement-not-found");
      out.push({ entitlementId: ent.entitlement.id, amountAgorot: a.amountAgorot });
    }
  }
  return out;
}
