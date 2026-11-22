import type { PaymentModel } from "@/lib/engines";
import { todayIso } from "@/lib/engines";
import type { TenantContext } from "@/lib/tenant";
import {
  getCapUtilization,
  getPayment,
  getYearBreakdown,
  getYearSummary,
  listActiveYears,
  listClaims,
  listEntitlements,
  listHouseholdEntitlements,
  listPayments,
} from "@/server/dal";
import { PAYABLE_CLAIM_STATUSES } from "@/server/dal/payments";

export type ClaimOption = { id: string; label: string; remainingAgorot: number | null };
export type GrantOption = { code: string; label: string };
export type AllocationRowInit = { kind: "claim" | "grant"; id: string; amountAgorot: number };
export type PaymentView = {
  id: string;
  receivedOn: string;
  payslipMonth: string | null;
  amountAgorot: number;
  allocatedAgorot: number;
  unallocatedAgorot: number;
  source: string;
  description: string | null;
  allocations: AllocationRowInit[];
};

/** Claims a payment can be assigned to (anything submitted and not yet closed or rejected), with the amount still open. */
export async function loadAllocationTargets(ctx: TenantContext): Promise<{ claims: ClaimOption[]; grants: GrantOption[] }> {
  const [claims, grantEnts] = await Promise.all([
    listClaims(ctx, { status: [...PAYABLE_CLAIM_STATUSES], limit: 500 }),
    listEntitlements({ paymentModel: "automatic_grant" }),
  ]);
  return {
    claims: claims.map((c) => {
      const target = c.expectedAgorot ?? c.requestedAgorot;
      return {
        id: c.id,
        label: [c.providerName, c.periodLabel].filter(Boolean).join(" · ") || "בקשה",
        remainingAgorot: target > 0 ? Math.max(0, target - c.receivedAgorot) : null,
      };
    }),
    grants: grantEnts.map((g) => ({ code: g.code, label: g.nameHe })),
  };
}

export async function loadMoneyOverview(ctx: TenantContext, yearParam: number | null, now: Date = new Date()) {
  const thisYear = Number(todayIso(now).slice(0, 4));
  const active = await listActiveYears(ctx);
  const years = [...new Set([thisYear, ...active])].sort((a, b) => b - a);
  const year = yearParam && years.includes(yearParam) ? yearParam : thisYear;

  const [summary, byProvider, byBeneficiary, caps, payments, targets, hhRows, ents] = await Promise.all([
    getYearSummary(ctx, year),
    getYearBreakdown(ctx, year, "provider"),
    getYearBreakdown(ctx, year, "beneficiary"),
    getCapUtilization(ctx, year),
    listPayments(ctx, { year, limit: 300 }),
    loadAllocationTargets(ctx),
    listHouseholdEntitlements(ctx),
    listEntitlements(),
  ]);

  const entById = new Map(ents.map((e) => [e.id, e]));
  const entCodeById = new Map(ents.map((e) => [e.id, e.code]));

  const details = await Promise.all(payments.map((p) => getPayment(ctx, p.id)));
  const paymentViews: PaymentView[] = payments.map((p, i) => ({
    id: p.id,
    receivedOn: p.receivedOn,
    payslipMonth: p.payslipMonth,
    amountAgorot: p.amountAgorot,
    allocatedAgorot: p.allocatedAgorot,
    unallocatedAgorot: p.unallocatedAgorot,
    source: p.source,
    description: p.description,
    allocations: (details[i]?.allocations ?? []).flatMap((a): AllocationRowInit[] => {
      if (a.claimId) return [{ kind: "claim", id: a.claimId, amountAgorot: a.amountAgorot }];
      const code = a.entitlementId ? entCodeById.get(a.entitlementId) : null;
      return code ? [{ kind: "grant", id: code, amountAgorot: a.amountAgorot }] : [];
    }),
  }));

  const wallets = hhRows
    .filter((h) => h.state !== "dismissed" && h.walletBalanceAgorot !== null && h.walletYear === year)
    .map((h) => {
      const e = entById.get(h.entitlementId);
      return { code: e?.code ?? h.entitlementId, name: e?.nameHe ?? "ארנק שנתי", balanceAgorot: h.walletBalanceAgorot as number, paymentModel: (e?.paymentModel ?? "annual_wallet") as PaymentModel };
    })
    .filter((w) => w.paymentModel === "annual_wallet");

  return { year, years, summary, byProvider, byBeneficiary, caps, payments: paymentViews, targets, wallets };
}
