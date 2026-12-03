import { ArrowRight, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { AmountText } from "@/components/features/rights/amount-text";
import { EntitlementControls } from "@/components/features/rights/entitlement-controls";
import { areaLabel, channelLabel, paymentModelLabel, paymentModelPlain, percentText, summarizeAmount, UNIT_LABELS, VAT_LABELS } from "@/components/features/rights/labels";
import { Button } from "@/components/ui/button";
import { DeadlineChip, EmptyState, formatDate, Money, PageHeader, PageSection, SourceCitation, UnknownAmount } from "@/components/shared";
import { resolveDeadline, todayIso } from "@/lib/engines";
import { getPublishedEntitlementByCode, getHouseholdEntitlement, toRateInput } from "@/server/dal";
import { getEligibilityMap } from "@/server/services/eligibility";
import { requireSession } from "@/server/session";

export const metadata = { title: "כרטיס זכאות" };

const STATUS_TEXT = {
  in_use: "אתם כבר משתמשים בזכות הזו",
  likely_eligible: "כנראה מגיעה לך",
  needs_check: "כדאי לבדוק",
  not_eligible: "כנראה לא רלוונטית כרגע",
} as const;

const BackLink = (
  <Link href="/rights" className="inline-flex min-h-11 items-center gap-1 text-primary underline underline-offset-4">
    <ArrowRight className="size-4 ltr:rotate-180" aria-hidden="true" />
    לכל הזכויות
  </Link>
);

function rateInForce(r: { validFrom: string | null; validTo: string | null }, today: string) {
  return (!r.validFrom || r.validFrom <= today) && (!r.validTo || r.validTo >= today);
}

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code: rawCode } = await params;
  const code = decodeURIComponent(rawCode);
  const { tenant } = await requireSession();
  const data = await getPublishedEntitlementByCode(code);
  if (!data) {
    return (
      <>
        <PageHeader title="כרטיס זכאות" eyebrow={BackLink} />
        <EmptyState icon={ShieldCheck} title="לא מצאנו את הזכות הזו" description="ייתכן שהקישור ישן. אפשר לחזור למפת הזכויות ולבחור משם." />
      </>
    );
  }
  const { entitlement: e, rates, citations } = data;
  const now = new Date();
  const today = todayIso(now);
  const [map, hh] = await Promise.all([getEligibilityMap(tenant, now), getHouseholdEntitlement(tenant, e.id)]);
  const result = map.find((m) => m.entitlement.code === code)?.result;

  const latestFetch = citations.reduce<Date | null>((acc, c) => (c.fetchedAt && (!acc || c.fetchedAt > acc) ? c.fetchedAt : acc), null);
  const rule = e.deadlineRule;
  let deadlineIso: string | null = null;
  if (rule?.type === "fixed_date" && typeof rule.value === "string") deadlineIso = resolveDeadline(rule.value, today);
  else if (rule?.type === "date_range" && rule.value && typeof rule.value === "object") {
    const to = (rule.value as { to?: string }).to;
    deadlineIso = to ? resolveDeadline(to, today) : null;
  }
  const channel = channelLabel(e.submissionChannel);
  const year = Number(today.slice(0, 4));
  const walletBalance = hh && hh.walletYear === year ? hh.walletBalanceAgorot : null;

  return (
    <>
      <PageHeader
        title={e.nameHe}
        eyebrow={BackLink}
        description={`${areaLabel(e.area)} · ${paymentModelLabel(e.paymentModel)}`}
        actions={
          result ? (
            <span className="inline-flex min-h-11 items-center rounded-full bg-secondary px-3 text-sm font-medium text-secondary-foreground">{STATUS_TEXT[result.status]}</span>
          ) : null
        }
      />

      <p className="mb-6 rounded-[12px] surface-attention-soft px-4 py-3 text-base text-attention-soft-foreground" data-testid="rights-disclaimer">
        המידע נאסף מאתר אגף השיקום{latestFetch ? ` ב-${formatDate(latestFetch)}` : ""}; יש לאמת מול האגף.
      </p>

      <PageSection title="במילים פשוטות">
        {e.summaryHe ? <p className="max-w-prose text-base">{e.summaryHe}</p> : null}
        <p className="max-w-prose text-base text-muted-foreground">
          <span className="font-medium text-foreground">איך זה עובד: </span>
          {paymentModelPlain(e.paymentModel)}
        </p>
        {result && result.reasonsHe.length > 0 ? (
          <div>
            <h3 className="mb-1 text-base font-bold text-brand-ink">למה זה מוצג לך</h3>
            <ul className="list-disc ps-5 text-base text-muted-foreground">
              {result.reasonsHe.map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </PageSection>

      <PageSection title="הסטטוס אצלי">
        <EntitlementControls code={e.code} initialState={hh?.state ?? null} isWallet={e.paymentModel === "annual_wallet"} walletBalanceAgorot={walletBalance} year={year} canWrite={tenant.role !== "helper_view"} />
      </PageSection>

      {e.eligibilityHe ? (
        <PageSection title="תנאי זכאות">
          <p className="max-w-prose text-base">{e.eligibilityHe}</p>
        </PageSection>
      ) : null}

      <PageSection title="סכומים" description="כל גרסאות התעריף שפורסמו. הגרסה שבתוקף היום מסומנת.">
        {rates.length === 0 ? (
          <p className="text-base">
            <UnknownAmount />
          </p>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2" data-testid="rate-versions">
            {rates.map((r) => {
              const current = rateInForce(r, today);
              return (
                <li key={r.id} className={`flex flex-col gap-1 rounded-[12px] bg-card p-4 ring-1 ${current ? "ring-2 ring-success" : "ring-border"}`}>
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-base font-medium">{r.labelHe}</p>
                    {current ? <span className="shrink-0 rounded-full surface-success-soft px-2.5 py-0.5 text-sm font-medium text-success">בתוקף כעת</span> : null}
                  </div>
                  <p className="text-lg font-bold text-brand-navy">
                    {r.amountAgorot === null ? <UnknownAmount /> : r.unit === "percent" ? <bdi>{percentText(r.amountAgorot)}</bdi> : <Money agorot={r.amountAgorot} />}{" "}
                    {r.unit !== "percent" ? <span className="text-base font-normal text-muted-foreground">{UNIT_LABELS[r.unit]}</span> : null}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {r.unit !== "percent" ? `${VAT_LABELS[r.vat]} · ` : ""}
                    {r.validFrom ? `מ-${formatDate(r.validFrom)}` : "ללא תאריך תחילה"}
                    {r.validTo ? ` עד ${formatDate(r.validTo)}` : ""}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
        {rates.length > 0 ? (
          <p className="text-base">
            <span className="text-sm text-muted-foreground">בקצרה: </span>
            <AmountText amount={summarizeAmount(rates.map(toRateInput), today)} />
          </p>
        ) : null}
      </PageSection>

      {e.requiredDocumentsHe.length > 0 ? (
        <PageSection title="מסמכים נדרשים">
          <ul className="list-disc ps-5 text-base">
            {e.requiredDocumentsHe.map((d, i) => (
              <li key={i}>{d}</li>
            ))}
          </ul>
        </PageSection>
      ) : null}

      <PageSection title="איך מגישים">
        {e.howToApplyHe ? <p className="max-w-prose text-base">{e.howToApplyHe}</p> : null}
        {channel ? (
          <p className="text-base">
            <span className="font-medium">ערוץ הגשה: </span>
            {channel}
          </p>
        ) : null}
        {e.priorApprovalRequired !== null ? (
          <p className="text-base">
            <span className="font-medium">אישור מראש: </span>
            {e.priorApprovalRequired ? "נדרש אישור מראש לפני ההוצאה." : "לא נדרש אישור מראש."}
          </p>
        ) : null}
        {e.deadlineHe || deadlineIso ? (
          <div className="flex flex-wrap items-center gap-2 text-base">
            <span className="font-medium">מועד אחרון:</span>
            {e.deadlineHe ? <span>{e.deadlineHe}</span> : null}
            {deadlineIso ? <DeadlineChip date={deadlineIso} /> : null}
          </div>
        ) : null}
        {e.notesHe ? <p className="max-w-prose text-base text-muted-foreground">{e.notesHe}</p> : null}
      </PageSection>

      <PageSection title="מקורות רשמיים">
        {citations.length === 0 ? (
          <p className="text-base text-muted-foreground">עוד לא צורף מקור רשמי לכרטיס הזה.</p>
        ) : (
          <ul className="flex flex-col gap-4">
            {citations.map((c) => (
              <li key={c.citationId} className="rounded-[12px] bg-card p-4 ring-1 ring-border">
                <SourceCitation url={c.url} title={c.title ?? undefined} fetchedAt={c.fetchedAt ?? now} quote={c.quoteHe} />
              </li>
            ))}
          </ul>
        )}
        <Button asChild variant="ghost" className="self-start">
          <Link href="/rights">חזרה למפת הזכויות</Link>
        </Button>
      </PageSection>
    </>
  );
}
