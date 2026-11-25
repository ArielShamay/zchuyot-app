import { Banknote, CalendarDays, ChevronDown } from "lucide-react";
import Link from "next/link";
import { Breakdown } from "@/components/features/money/breakdown";
import { loadMoneyOverview } from "@/components/features/money/data";
import { PaymentsPanel } from "@/components/features/money/payments-panel";
import { Button } from "@/components/ui/button";
import { CapMeter, EmptyState, ListRow, Money, PageHeader, PageSection, SectionList, StatCard } from "@/components/shared";
import { getEligibilityProfile } from "@/server/dal";
import { requireSession } from "@/server/session";

export const metadata = { title: "כסף" };

export default async function Page({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const { tenant } = await requireSession();
  const sp = await searchParams;
  const yearParam = sp.year && /^\d{4}$/.test(sp.year) ? Number(sp.year) : null;
  const [d, profile] = await Promise.all([loadMoneyOverview(tenant, yearParam), getEligibilityProfile(tenant)]);
  const s = d.summary;
  const needsAttention = s.unexplainedGapCount > 0 || s.unidentifiedAgorot > 0;
  const hint = (n: number) => (n > 0 ? `ועוד ${n} ללא סכום ידוע` : undefined);

  return (
    <>
      <PageHeader
        title="כסף"
        description="מה כבר חזר אליך, מה בדרך, ומה עוד אפשר להגיש."
        actions={
          <>
            <Button asChild variant="outline">
              <Link href="/money/payslips">
                <Banknote aria-hidden="true" />
                תלושים
              </Link>
            </Button>
            {profile ? (
              <Button asChild variant="outline">
                <Link href="/money/grants">
                  <CalendarDays aria-hidden="true" />
                  לוח מענקים
                </Link>
              </Button>
            ) : null}
          </>
        }
      />

      <nav aria-label="בחירת שנה" className="mb-6 flex flex-wrap gap-2">
        {d.years.map((y) => (
          <Link
            key={y}
            href={`/money?year=${y}`}
            aria-current={y === d.year ? "page" : undefined}
            className={`inline-flex min-h-12 min-w-20 items-center justify-center rounded-full px-5 text-base font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50 ${y === d.year ? "surface-avatar text-brand-navy-foreground" : "bg-card text-primary ring-1 ring-border hover:bg-secondary"}`}
          >
            {y}
          </Link>
        ))}
      </nav>

      <section aria-label={`סיכום ${d.year}`} className="mb-4 grid grid-cols-1 gap-3 min-[480px]:grid-cols-2 lg:grid-cols-3" data-testid="money-stats">
        <StatCard label="התקבל" value={<Money agorot={s.receivedAgorot} />} tone="success" valueClassName="text-3xl" />
        <StatCard label="בדרך" tone="navy" valueClassName="text-3xl" value={<Money agorot={s.inTransitAgorot} />} hint={hint(s.inTransitUnknownCount) ?? "בקשות שהוגשו וטרם שולמו"} href={`/claims?status=in_transit&year=${d.year}`} />
        <StatCard label="טרם הוגש" valueClassName="text-3xl text-brand-navy" value={<Money agorot={s.notSubmittedAgorot} />} hint={hint(s.notSubmittedUnknownCount) ?? "הוצאות שעוד לא בבקשה"} href="/submissions" />
      </section>

      <details className="group mb-8 rounded-xl bg-card ring-1 ring-border" open={needsAttention} data-testid="money-more-stats">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 px-4 text-lg font-bold text-brand-ink">
          עוד נתונים
          <ChevronDown className="size-5 transition-transform group-open:rotate-180" aria-hidden="true" />
        </summary>
        <div className="grid grid-cols-1 gap-3 px-4 pb-4 min-[480px]:grid-cols-2 lg:grid-cols-3">
          <StatCard label="השתתפות עצמית" valueClassName="text-3xl text-brand-navy" value={<Money agorot={s.selfParticipationAgorot} />} hint="ההפרש בין מה ששולם לתעריף הרשמי" />
          <StatCard
            label="פער לא מוסבר"
            value={<Money agorot={s.unexplainedGapAgorot} />}
            tone={s.unexplainedGapCount > 0 ? "attention" : "default"}
            hint={s.unexplainedGapCount > 0 ? `ב-${s.unexplainedGapCount} בקשות. אפשר לבדוק` : "אין פערים שצריך לברר"}
            href={s.unexplainedGapCount > 0 ? `/claims?gap=unexplained&year=${d.year}` : undefined}
          />
          <StatCard
            label="כסף שנכנס ולא זוהה"
            value={<Money agorot={s.unidentifiedAgorot} />}
            tone={s.unidentifiedAgorot > 0 ? "attention" : "default"}
            hint={s.unidentifiedAgorot > 0 ? "כדאי לשייך לבקשה או למענק" : "הכול שויך"}
            href={s.unidentifiedAgorot > 0 ? "#payments" : undefined}
          />
        </div>
      </details>

      <PageSection title="פירוט לפי ספק או מוטב" description={`הוצאות ${d.year} מול ההחזר הצפוי לפי התעריף הרשמי.`}>
        <Breakdown byProvider={d.byProvider} byBeneficiary={d.byBeneficiary} year={d.year} />
      </PageSection>

      <PageSection title="ניצול תקרות" description="רק היכן שהאתר הרשמי מפרסם תקרה שנתית.">
        {d.caps.length === 0 && d.wallets.length === 0 ? (
          <EmptyState title="אין תקרות להצגה" description="כשיהיו הוצאות בזכויות עם תקרה שנתית, הניצול יופיע כאן." />
        ) : (
          <div className="flex flex-col gap-4">
            {d.caps.length > 0 ? (
              <ul className="flex flex-col gap-4 rounded-[12px] bg-card p-4 ring-1 ring-border" data-testid="cap-list">
                {d.caps.map((c) => (
                  <li key={`${c.familyMemberId}|${c.entitlementId}`}>
                    <CapMeter label={`${c.memberName} · ${c.entitlementName}`} used={c.usedAgorot} cap={c.capAgorot} />
                  </li>
                ))}
              </ul>
            ) : null}
            {d.wallets.length > 0 ? (
              <SectionList title="ארנקים שנתיים" description="היתרה שעדכנת בכרטיס הזכות.">
                {d.wallets.map((w) => (
                  <ListRow key={w.code} title={w.name} description={`יתרה ל-${d.year}`} trailing={<Money agorot={w.balanceAgorot} />} href={`/rights/${w.code}`} />
                ))}
              </SectionList>
            ) : null}
          </div>
        )}
      </PageSection>

      <PageSection title="תשלומים שהתקבלו" description="אפשר לשייך כל תשלום לבקשה או למענק, גם בפיצול." id="payments">
        <PaymentsPanel payments={d.payments} claims={d.targets.claims} grants={d.targets.grants} year={d.year} canWrite={tenant.role !== "helper_view"} />
      </PageSection>
    </>
  );
}
