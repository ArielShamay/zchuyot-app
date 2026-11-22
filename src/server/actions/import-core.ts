import { createClaimFromExpenses, createExpense, createFamilyMember, createPayment, createProvider, allocatePayment, ensureSelfMember, listFamilyMembers, listProviders, transitionClaim } from "@/server/dal";
import { canWrite } from "@/lib/tenant";
import { DomainError, forbidden } from "@/server/dal/errors";
import type { TenantContext } from "@/server/dal/_shared";
import { recomputeExpectedRefunds } from "@/server/services/expectations";
import type { ClaimStatus } from "@/lib/engines";

/** NOT a server action file (no "use server"): called by actions/import.ts with a trusted tenant context. */

export type ImportRowInput = {
  rowNumber: number;
  date: string;
  provider: string;
  beneficiary: string;
  description: string;
  requestedAgorot: number;
  payments: { amountAgorot: number; month: string | null }[];
  status: "not_submitted" | "submitted" | "in_review" | "needs_completion" | "rejected" | "paid";
  notes: string;
};

export type ImportOptions = {
  entitlementId: string;
  /** family member used when a row has no beneficiary; null = the account holder ("self") */
  defaultBeneficiaryId: string | null;
  selfName: string;
  now?: Date;
};

export type ImportSummary = {
  rows: number;
  expensesCreated: number;
  duplicatesSkipped: number;
  claimsCreated: number;
  paymentsCreated: number;
  providersCreated: number;
  membersCreated: number;
  errors: { rowNumber: number; message: string }[];
};

const key = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();
const NOTE = "יובא מקובץ";

function lastDayOfMonthCapped(monthIso: string, todayIso: string): string {
  const [y, m] = monthIso.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  return last > todayIso ? todayIso : last;
}

function atDate(dateIso: string, now: Date): Date {
  const d = new Date(`${dateIso}T09:00:00Z`);
  return d > now ? now : d;
}

/**
 * Creates providers / family members / expenses / claims / payments through the DAL. Row failures never stop the import:
 * they are reported per row. Duplicate receipts (same provider, beneficiary, date, amount) are skipped, so re-running
 * the same file is safe.
 */
export async function runImport(ctx: TenantContext, rows: ImportRowInput[], opts: ImportOptions): Promise<ImportSummary> {
  if (!canWrite(ctx)) throw forbidden("יש לך הרשאת צפייה בלבד, ולכן אי אפשר לייבא נתונים.");
  const now = opts.now ?? new Date();
  const today = now.toISOString().slice(0, 10);
  const summary: ImportSummary = { rows: rows.length, expensesCreated: 0, duplicatesSkipped: 0, claimsCreated: 0, paymentsCreated: 0, providersCreated: 0, membersCreated: 0, errors: [] };

  const providers = new Map((await listProviders(ctx)).map((p) => [key(p.name), p.id]));
  const members = new Map((await listFamilyMembers(ctx, { includeInactive: true })).map((m) => [key(m.name), m.id]));
  let defaultMemberId = opts.defaultBeneficiaryId;
  if (!defaultMemberId) defaultMemberId = (await ensureSelfMember(ctx, opts.selfName)).id;

  async function providerId(name: string): Promise<string> {
    const label = name.trim() || "לא צוין";
    const k = key(label);
    const hit = providers.get(k);
    if (hit) return hit;
    const created = await createProvider(ctx, { name: label.slice(0, 120), kind: "other" });
    providers.set(k, created.id);
    summary.providersCreated += 1;
    return created.id;
  }
  async function memberId(name: string): Promise<string> {
    if (!name.trim()) return defaultMemberId as string;
    const k = key(name);
    const hit = members.get(k);
    if (hit) return hit;
    const created = await createFamilyMember(ctx, { name: name.trim().slice(0, 80), relation: "other", isActive: true });
    members.set(k, created.id);
    summary.membersCreated += 1;
    return created.id;
  }

  const years = new Set<number>();
  for (const r of rows) {
    try {
      const expense = await (async () => {
        try {
          return await createExpense(ctx, {
            familyMemberId: await memberId(r.beneficiary),
            providerId: await providerId(r.provider),
            entitlementId: opts.entitlementId,
            serviceDate: r.date,
            units: 1,
            amountPaidAgorot: r.requestedAgorot,
            notes: [r.description, r.notes].filter(Boolean).join(" · ") || null,
          });
        } catch (e) {
          if (e instanceof DomainError && e.code === "conflict" && e.details?.duplicate) return null;
          throw e;
        }
      })();
      if (!expense) {
        summary.duplicatesSkipped += 1;
        continue;
      }
      summary.expensesCreated += 1;
      years.add(Number(r.date.slice(0, 4)));
      if (r.status === "not_submitted") continue;

      const claim = await createClaimFromExpenses(ctx, [expense.id], { periodLabel: r.date.slice(0, 7), now });
      summary.claimsCreated += 1;
      const at = atDate(r.date, now);
      const go = (to: ClaimStatus, note: string = NOTE) => transitionClaim(ctx, claim.id, to, { at, note });
      await go("submitted");
      if (r.status === "in_review") await go("in_review");
      else if (r.status === "needs_completion") await go("needs_completion");
      else if (r.status === "rejected") await go("rejected", `${NOTE}: נדחתה`);

      if (r.payments.length > 0 && r.status !== "rejected") {
        // allocate each payment to this claim; the DAL derives paid / partially_paid from the totals
        for (const p of r.payments) {
          const receivedOn = p.month ? lastDayOfMonthCapped(p.month, today) : r.date > today ? today : r.date;
          const payment = await createPayment(ctx, {
            receivedOn,
            payslipMonth: p.month,
            amountAgorot: p.amountAgorot,
            source: "payslip",
            description: `${NOTE}${r.description ? `: ${r.description}` : ""}`.slice(0, 200),
          });
          await allocatePayment(ctx, payment.id, [{ claimId: claim.id, amountAgorot: p.amountAgorot }], now);
          summary.paymentsCreated += 1;
        }
      }
    } catch (e) {
      summary.errors.push({ rowNumber: r.rowNumber, message: e instanceof DomainError ? e.messageHe : "לא הצלחנו לייבא את השורה הזו." });
    }
  }

  for (const year of years) {
    try {
      await recomputeExpectedRefunds(ctx, { year });
    } catch {
      // expected refunds are recomputed again by the daily job
    }
  }
  return summary;
}
