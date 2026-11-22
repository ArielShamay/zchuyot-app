import { and, eq } from "drizzle-orm";
import { matchEligibility, todayIso, type CatalogEntitlement, type EligibilityResult, type FamilyMemberInput, type ProfileInput } from "@/lib/engines";
import { db, schema, type TenantContext } from "@/server/dal/_shared";
import { loadCatalogForEngines } from "@/server/dal/catalog";
import { listHouseholdEntitlements } from "@/server/dal/household-entitlements";
import { getEligibilityProfile, listFamilyMembers } from "@/server/dal/profile";

export type EligibilityEntry = { entitlement: CatalogEntitlement; result: EligibilityResult };

export async function loadEngineInputs(ctx: TenantContext) {
  const [profileRow, familyRows] = await Promise.all([getEligibilityProfile(ctx), listFamilyMembers(ctx)]);
  const profile: ProfileInput | null = profileRow
    ? {
        disabilityPercent: profileRow.disabilityPercent,
        special100plus: profileRow.special100plus,
        injuryTypes: profileRow.injuryTypes,
        recognizedAt: profileRow.recognizedAt,
        recognizedBefore1996: profileRow.recognizedBefore1996,
        benefitTypes: profileRow.benefitTypes,
      }
    : null;
  const family: FamilyMemberInput[] = familyRows.map((f) => ({ id: f.id, name: f.name, relation: f.relation, birthDate: f.birthDate, schoolGradeOverride: f.schoolGradeOverride, isActive: f.isActive }));
  return { profile, family };
}

/** Entitlement codes the household already uses: active household entitlement, or any expense / approval against it. */
export async function loadUsageCodes(ctx: TenantContext): Promise<{ inUse: Set<string>; dismissed: Set<string> }> {
  const [hh, expenseEnts, approvalEnts, catalog] = await Promise.all([
    listHouseholdEntitlements(ctx),
    db.selectDistinct({ id: schema.expenses.entitlementId }).from(schema.expenses).where(eq(schema.expenses.householdId, ctx.householdId)),
    db.selectDistinct({ id: schema.approvals.entitlementId }).from(schema.approvals).where(and(eq(schema.approvals.householdId, ctx.householdId), eq(schema.approvals.status, "active"))),
    db.select({ id: schema.entitlements.id, code: schema.entitlements.code }).from(schema.entitlements),
  ]);
  const codeById = new Map(catalog.map((c) => [c.id, c.code]));
  const inUse = new Set<string>();
  const dismissed = new Set<string>();
  for (const h of hh) {
    const code = codeById.get(h.entitlementId);
    if (!code) continue;
    if (h.state === "active") inUse.add(code);
    if (h.state === "dismissed") dismissed.add(code);
  }
  for (const r of [...expenseEnts, ...approvalEnts]) {
    const code = codeById.get(r.id);
    if (code) inUse.add(code);
  }
  return { inUse, dismissed };
}

/** "Rights map": for each published catalog entitlement, in_use | likely_eligible | needs_check | not_eligible with Hebrew reasons. */
export async function getEligibilityMap(ctx: TenantContext, now: Date = new Date()): Promise<EligibilityEntry[]> {
  const [{ profile, family }, catalog, usage] = await Promise.all([loadEngineInputs(ctx), loadCatalogForEngines(), loadUsageCodes(ctx)]);
  const results = matchEligibility({ profile, family, entitlements: catalog, inUseCodes: usage.inUse, dismissedCodes: usage.dismissed, refDate: todayIso(now) });
  const byCode = new Map(catalog.map((c) => [c.code, c]));
  return results.map((r) => ({ entitlement: byCode.get(r.code) as CatalogEntitlement, result: r }));
}
