import { formatDate, formatMoney, formatReceipts, formatSessions } from "@/components/shared/format";
import { periodText, type ClaimChannel } from "@/components/features/claims/labels";
import type { BasketView } from "@/components/features/submissions/types";
import { getEntitlementWithCitationsById, listDocumentsForEntities, listExpensesByIds, listFamilyMembers, previewMonthlyBaskets } from "@/server/dal";
import type { TenantContext } from "@/lib/tenant";

const CHANNEL_HE: Record<string, string> = {
  personal_area: "אזור אישי באתר",
  email: "מייל",
  mail: "דואר",
  district_clinic: "לשכת שיקום מחוזית",
  app: "אפליקציית Shikum.Me",
  automatic: "אוטומטי, בלי הגשה",
  provider: "דרך הספק",
  other: "אחר",
};

const DEFAULT_CHANNEL: Record<string, ClaimChannel> = {
  personal_area: "personal_area",
  email: "email",
  mail: "mail",
  district_clinic: "district_clinic",
  app: "shikum_me",
};

const NO_PERSONAL_AREA = new Set(["email", "mail", "district_clinic", "provider", "automatic"]);

/** Same-origin MIME types the merged PDF can embed. */
const MERGEABLE = new Set(["application/pdf", "image/jpeg", "image/png"]);

export async function loadBaskets(ctx: TenantContext): Promise<BasketView[]> {
  const baskets = await previewMonthlyBaskets(ctx);
  if (baskets.length === 0) return [];

  const expenseIds = [...new Set(baskets.flatMap((b) => b.expenseIds))];
  const [expenses, docs, members] = await Promise.all([
    listExpensesByIds(ctx, expenseIds),
    listDocumentsForEntities(ctx, "expense", expenseIds),
    listFamilyMembers(ctx, { includeInactive: true }),
  ]);
  const memberName = new Map(members.map((m) => [m.id, m.name]));
  const expenseById = new Map(expenses.map((e) => [e.id, e]));
  const docsByExpense = new Map<string, typeof docs>();
  for (const d of docs) {
    if (!d.entityId) continue;
    docsByExpense.set(d.entityId, [...(docsByExpense.get(d.entityId) ?? []), d]);
  }

  const entitlementIds = [...new Set(baskets.map((b) => b.entitlementId))];
  const catalog = new Map<string, Awaited<ReturnType<typeof getEntitlementWithCitationsById>>>();
  for (const id of entitlementIds) catalog.set(id, await getEntitlementWithCitationsById(id));

  return baskets.map((b) => {
    const cat = catalog.get(b.entitlementId) ?? null;
    const ent = cat?.entitlement ?? null;
    const channel = ent?.submissionChannel ?? null;
    const entitlementName = ent?.nameHe ?? "החזר הוצאות";

    const receipts = b.expenseIds
      .map((id) => expenseById.get(id))
      .filter((e): e is NonNullable<typeof e> => Boolean(e))
      .map((e) => {
        const files = docsByExpense.get(e.id) ?? [];
        const mergeable = files.filter((f) => MERGEABLE.has(f.mime)).length;
        return {
          id: e.id,
          serial: e.serial,
          memberName: memberName.get(e.familyMemberId) ?? null,
          createdAt: e.createdAt.toISOString(),
          serviceDate: e.serviceDate,
          receiptNumber: e.receiptNumber,
          amountAgorot: e.amountPaidAgorot,
          expectedAgorot: e.expectedRefundAgorot,
          units: e.units,
          hasFile: files.length > 0,
          unsupportedFiles: files.length - mergeable,
          mergeableFiles: mergeable,
        };
      });

    const dates = [
      ...new Set(
        b.expenseIds.flatMap((id) => {
          const e = expenseById.get(id);
          if (!e) return [];
          return e.sessionDates.length > 0 ? e.sessionDates : [e.serviceDate];
        }),
      ),
    ].sort();
    const units = receipts.reduce((s, r) => s + r.units, 0);
    const copyText = [
      `בקשה להחזר הוצאות: ${entitlementName}`,
      `ספק: ${b.providerName}`,
      `תקופה: ${periodText(b.month)}`,
      `מצורפות ${formatReceipts(receipts.length)}, ${formatSessions(units)}`,
      dates.length > 0 ? `תאריכי טיפול: ${dates.map((d) => formatDate(d)).join(", ")}` : null,
      `סכום ששולם לספק: ${formatMoney(b.requestedAgorot)}`,
      b.expectedAgorot !== null ? `סכום החזר משוער: ${formatMoney(b.expectedAgorot)}` : null,
    ]
      .filter(Boolean)
      .join("\n");

    const c0 = cat?.citations[0] ?? null;
    return {
      key: `${b.providerId}|${b.entitlementId}|${b.month}`,
      providerId: b.providerId,
      providerName: b.providerName,
      entitlementId: b.entitlementId,
      entitlementName,
      month: b.month,
      requestedAgorot: b.requestedAgorot,
      expectedAgorot: b.expectedAgorot,
      unknownCount: b.unknownCount,
      receipts,
      checklist: ent?.requiredDocumentsHe ?? [],
      howToApplyHe: ent?.howToApplyHe ?? "",
      submissionChannelHe: channel ? (CHANNEL_HE[channel] ?? channel) : null,
      defaultChannel: (channel && DEFAULT_CHANNEL[channel]) || "personal_area",
      showPersonalAreaButton: !channel || !NO_PERSONAL_AREA.has(channel),
      citation: c0 ? { url: c0.url, title: c0.title ?? null, fetchedAt: c0.fetchedAt ? c0.fetchedAt.toISOString() : null, quote: c0.quoteHe ?? null } : null,
      copyText,
    };
  });
}
