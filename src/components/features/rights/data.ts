import { todayIso, type EligibilityStatus, type PaymentModel } from "@/lib/engines";
import type { TenantContext } from "@/lib/tenant";
import { listEntitlements, listHouseholdEntitlements } from "@/server/dal";
import { getEligibilityMap } from "@/server/services/eligibility";
import { areaLabel, summarizeAmount, type AmountSummary } from "./labels";

export type RightsItem = {
  code: string;
  name: string;
  area: string;
  areaLabel: string;
  paymentModel: PaymentModel;
  summary: string;
  status: EligibilityStatus;
  reasons: string[];
  amount: AmountSummary;
  /** Household state, when the household set one. */
  householdState: "active" | "inactive" | "to_check" | "dismissed" | null;
};

/** Server-side: the rights map as plain serialisable items for the client explorer. */
export async function loadRightsItems(ctx: TenantContext, now: Date = new Date()): Promise<RightsItem[]> {
  const today = todayIso(now);
  const [map, ents, hh] = await Promise.all([getEligibilityMap(ctx, now), listEntitlements(), listHouseholdEntitlements(ctx)]);
  const summaryByCode = new Map(ents.map((e) => [e.code, e.summaryHe]));
  const stateById = new Map(hh.map((h) => [h.entitlementId, h.state]));
  return map.map(({ entitlement: e, result }) => ({
    code: e.code,
    name: e.nameHe,
    area: e.area ?? "other",
    areaLabel: areaLabel(e.area),
    paymentModel: e.paymentModel,
    summary: summaryByCode.get(e.code) ?? "",
    status: result.status,
    reasons: result.reasonsHe,
    amount: summarizeAmount(e.rates, today),
    householdState: e.id ? (stateById.get(e.id) ?? null) : null,
  }));
}
