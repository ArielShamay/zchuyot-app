import { ArrowRight, Banknote } from "lucide-react";
import Link from "next/link";
import { loadAllocationTargets } from "@/components/features/money/data";
import { PayslipColumnsHelp } from "@/components/features/payslips/columns-help";
import { loadMonthSummary, loadSuggestions } from "@/components/features/payslips/data";
import { LineMatcher } from "@/components/features/payslips/line-matcher";
import { EmptyState, formatMonth, Money, PageHeader, PageSection } from "@/components/shared";
import { getPayslip, listPayslipCodes } from "@/server/dal";
import { requireSession } from "@/server/session";

export const metadata = { title: "פרטי תלוש" };

const BackLink = (
  <Link href="/money/payslips" className="inline-flex min-h-11 items-center gap-1 text-primary underline underline-offset-4">
    <ArrowRight className="size-4 ltr:rotate-180" aria-hidden="true" />
    לכל התלושים
  </Link>
);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { tenant } = await requireSession();
  const data = UUID.test(id) ? await getPayslip(tenant, id) : null;
  if (!data) {
    return (
      <>
        <PageHeader title="פרטי תלוש" eyebrow={BackLink} />
        <EmptyState icon={Banknote} title="לא מצאנו את התלוש הזה" description="אפשר לחזור לרשימת התלושים ולבחור משם." />
      </>
    );
  }
  const { payslip, lines } = data;
  const [targets, codes] = await Promise.all([loadAllocationTargets(tenant), listPayslipCodes()]);
  const claimLabels = new Map(targets.claims.map((c) => [c.id, c.label]));
  const grantLabels = new Map(targets.grants.map((g) => [g.code, g.label]));
  const [suggestions, summary] = await Promise.all([loadSuggestions(tenant, payslip.id, claimLabels, grantLabels), loadMonthSummary(tenant, payslip.month, lines)]);
  const codeLabel = new Map(codes.map((c) => [c.code, c.labelHe]));
  const canWrite = tenant.role !== "helper_view";

  return (
    <>
      <PageHeader title={`תלוש ${formatMonth(payslip.month)}`} eyebrow={BackLink} description="לכל שורה אפשר לאשר התאמה מוצעת, לשייך ידנית (גם בפיצול), או לסמן שהיא לא קשורה להחזר." />

      <section aria-labelledby="ps-summary" className="mb-6 flex flex-col gap-2 rounded-[12px] bg-card p-4 ring-1 ring-border" data-testid="payslip-summary">
        <h2 id="ps-summary" className="text-lg font-bold text-brand-ink">
          סיכום החודש
        </h2>
        <p className="text-base">
          {summary.receivedAgorot > 0 ? (
            <>
              החודש נכנסו <Money agorot={summary.receivedAgorot} className="font-bold text-brand-navy" /> בהחזרים
            </>
          ) : (
            "עוד לא שויך כסף להחזרים בחודש הזה"
          )}
          {summary.closedClaims > 0 ? <>, {summary.closedClaims === 1 ? "בקשה אחת נסגרה" : `${summary.closedClaims} בקשות נסגרו`}</> : null}.
        </p>
        {summary.missingGrants.map((g) => (
          <p key={g.code} className="rounded-lg surface-attention-soft px-3 py-2 text-base text-attention-soft-foreground">
            מענק {g.name}
            {g.expectedAgorot !== null ? (
              <>
                {" "}
                (<Money agorot={g.expectedAgorot} />)
              </>
            ) : null}{" "}
            הצפוי לא הופיע.{" "}
            <Link href={`/rights/${g.code}`} className="font-medium underline underline-offset-4">
              לבדוק?
            </Link>
          </p>
        ))}
        {summary.unmatchedLines > 0 ? <p className="text-base text-muted-foreground">{summary.unmatchedLines === 1 ? "שורה אחת" : `${summary.unmatchedLines} שורות`} עדיין מחכות להתאמה.</p> : null}
      </section>

      <div className="mb-6">
        <PayslipColumnsHelp />
      </div>

      <PageSection title="שורות התלוש">
        <ul className="flex flex-col gap-4">
          {lines.map((l) => (
            <LineMatcher
              key={l.id}
              line={{ id: l.id, code: l.code, codeLabel: l.code ? (codeLabel.get(l.code) ?? null) : null, label: l.label, currentAgorot: l.currentAgorot, diffAgorot: l.diffAgorot, matched: l.matched }}
              suggestions={suggestions.get(l.id) ?? []}
              claims={targets.claims}
              grants={targets.grants}
              canWrite={canWrite}
            />
          ))}
        </ul>
      </PageSection>
    </>
  );
}
