import { getEntitlementById, loadCatalogForEngines } from "@/server/dal/catalog";
import { listExpenses } from "@/server/dal/expenses";
import { listFamilyMembers } from "@/server/dal/profile";
import { listApprovals, listProviders } from "@/server/dal/providers";
import type { TenantContext } from "@/lib/tenant";
import type { EntitlementOpt, ReceiptFormData } from "./types";
import { subcategoriesOf, unitModeOf } from "./data-units";

/** Payment models that make sense for a receipt the family paid (the rest are automatic grants and discounts). */
const RECEIPT_MODELS = new Set(["claim_refund", "direct_provider", "annual_wallet", "event_grant"]);

/** Everything the receipt forms need: providers, family, catalog entitlements, active approvals and history defaults. */
export async function loadReceiptFormData(
  ctx: TenantContext,
  /** Rows an existing receipt already points at (they may be hidden / unpublished) so the edit form can show them. */
  keep: { providerId?: string; memberId?: string; entitlementId?: string } = {},
): Promise<ReceiptFormData> {
  const [allProviders, allMembers, catalog, approvals, recent] = await Promise.all([
    listProviders(ctx),
    listFamilyMembers(ctx, { includeInactive: true }),
    loadCatalogForEngines(),
    listApprovals(ctx, { status: "active" }),
    listExpenses(ctx, { limit: 300 }),
  ]);

  const providers = allProviders.filter((p) => p.isActive || p.id === keep.providerId);
  const members = allMembers.filter((m) => m.isActive || m.id === keep.memberId);
  const usedEntitlementIds = new Set<string>([
    ...providers.map((p) => p.entitlementId).filter((x): x is string => !!x),
    ...recent.map((e) => e.entitlementId),
  ]);
  let relevant = catalog.filter((c) => RECEIPT_MODELS.has(c.paymentModel) || usedEntitlementIds.has(c.id ?? ""));
  if (relevant.length === 0) relevant = catalog;
  const entitlements: EntitlementOpt[] = relevant
    .filter((c): c is typeof c & { id: string } => !!c.id)
    .map((c) => ({ id: c.id, code: c.code, nameHe: c.nameHe, area: c.area ?? "process", unit: unitModeOf(c.rates), subcategories: subcategoriesOf(c.rates) }))
    .sort((a, b) => a.area.localeCompare(b.area) || a.nameHe.localeCompare(b.nameHe, "he"));

  // Entitlements already in use may be unpublished drafts (not in the catalog read): add them so they stay selectable.
  const missing = [...usedEntitlementIds, ...(keep.entitlementId ? [keep.entitlementId] : [])].filter((id) => !entitlements.some((e) => e.id === id));
  for (const id of new Set(missing)) {
    const e = await getEntitlementById(id);
    if (e) entitlements.push({ id: e.id, code: e.code, nameHe: e.nameHe, area: e.area, unit: "single", subcategories: [] });
  }

  const history: ReceiptFormData["history"] = {};
  for (const e of recent) {
    // `recent` is newest first: the first receipt per provider wins.
    if (!history[e.providerId]) history[e.providerId] = { memberId: e.familyMemberId, entitlementId: e.entitlementId };
  }

  return {
    providers: providers.map((p) => ({
      id: p.id,
      name: p.name,
      kind: p.kind,
      subcategory: p.subcategory,
      entitlementId: p.entitlementId,
      businessNumber: p.businessNumber,
      chargesVat: p.chargesVat,
    })),
    members: members.map((m) => ({ id: m.id, name: m.name, relation: m.relation })),
    entitlements,
    approvals: approvals.map((a) => ({
      providerId: a.providerId,
      entitlementId: a.entitlementId,
      familyMemberId: a.familyMemberId,
      issuedAt: a.issuedAt,
      validUntil: a.validUntil,
    })),
    recentProviderId: recent[0]?.providerId ?? null,
    history,
  };
}
