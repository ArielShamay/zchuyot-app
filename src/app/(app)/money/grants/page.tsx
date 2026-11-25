import { CalendarDays, CircleCheck, CircleDashed, CircleHelp } from "lucide-react";
import Link from "next/link";
import { loadGrantCalendar, type GrantCell } from "@/components/features/money/grants-data";
import { MONTH_NAMES_HE } from "@/components/features/rights/labels";
import { EmptyState, Money, PageHeader, PageSection, SourceCitation, UnknownAmount } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { getEligibilityProfile } from "@/server/dal";
import { requireSession } from "@/server/session";

export const metadata = { title: "לוח מענקים" };

function StatusChip({ g }: { g: GrantCell }) {
  if (g.status === "received")
    return (
      <span className="inline-flex min-h-7 items-center gap-1.5 rounded-full surface-success-soft px-3 text-sm font-medium text-success">
        <CircleCheck className="size-4" aria-hidden="true" />
        התקבל
      </span>
    );
  if (g.status === "missing")
    return (
      <span className="inline-flex min-h-7 items-center gap-1.5 rounded-full surface-attention-soft px-3 text-sm font-medium text-attention-soft-foreground">
        <CircleHelp className="size-4" aria-hidden="true" />
        לא הופיע
      </span>
    );
  return (
    <span className="inline-flex min-h-7 items-center gap-1.5 rounded-full bg-secondary px-3 text-sm font-medium text-secondary-foreground">
      <CircleDashed className="size-4" aria-hidden="true" />
      {g.possible ? "ייתכן שמגיע" : "צפוי"}
    </span>
  );
}

export default async function Page({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const { tenant } = await requireSession();
  const sp = await searchParams;
  const thisYear = new Date().getFullYear();
  const year = sp.year && /^\d{4}$/.test(sp.year) ? Math.min(Math.max(Number(sp.year), 2000), thisYear + 1) : thisYear;
  const profile = await getEligibilityProfile(tenant);
  if (!profile) {
    return (
      <>
        <PageHeader title="לוח מענקים" description="מענקים שמגיעים אוטומטית בתלוש, לפי הפרופיל שלך." />
        <EmptyState
          icon={CalendarDays}
          title="הלוח מחכה לפרופיל"
          description="כדי לדעת אילו מענקים צפויים לך ומתי, צריך קודם למלא כמה פרטים בפרופיל. זה לוקח כמה דקות, והכול אופציונלי."
          action={
            <Button asChild size="lg">
              <Link href="/onboarding">למילוי הפרופיל</Link>
            </Button>
          }
        />
      </>
    );
  }
  const { months, sources } = await loadGrantCalendar(tenant, year);
  const any = months.some((m) => m.grants.length > 0);

  return (
    <>
      <PageHeader title="לוח מענקים" description={`מענקים שמגיעים אוטומטית בתלוש, לפי הפרופיל שלך. הסכומים והמועדים מהאתר הרשמי של האגף, ויש לאמת מולו.`} />

      <nav aria-label="בחירת שנה" className="mb-6 flex flex-wrap items-center gap-2">
        {[year - 1, year, year + 1]
          .filter((y) => y <= thisYear + 1)
          .map((y) => (
            <Link
              key={y}
              href={`/money/grants?year=${y}`}
              aria-current={y === year ? "page" : undefined}
              className={`inline-flex min-h-12 min-w-20 items-center justify-center rounded-full px-5 text-base font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50 ${y === year ? "surface-avatar text-brand-navy-foreground" : "bg-card text-primary ring-1 ring-border hover:bg-secondary"}`}
            >
              {y}
            </Link>
          ))}
      </nav>

      {!any ? (
        <EmptyState
          icon={CalendarDays}
          title="אין מענקים אוטומטיים להצגה"
          description="ייתכן שהפרופיל עוד לא מולא, או שבקטלוג עוד אין מענקים עם חודש תשלום. אפשר לעדכן את הפרופיל."
          action={
            <Link href="/settings/profile" className="font-medium text-primary underline underline-offset-4">
              לפרופיל שלי
            </Link>
          }
        />
      ) : (
        <ol className="grid gap-3 md:grid-cols-2 lg:grid-cols-3" aria-label={`מענקים צפויים ב-${year}`} data-testid="grants-calendar">
          {months.map((m) => (
            <li key={m.month} className="flex flex-col gap-2 rounded-[12px] bg-card p-4 ring-1 ring-border" data-testid="grant-month">
              <h2 className="text-lg font-bold text-brand-ink">{MONTH_NAMES_HE[m.monthNumber - 1]}</h2>
              {m.grants.length === 0 ? (
                <p className="text-base text-muted-foreground">אין מענק צפוי</p>
              ) : (
                <ul className="flex flex-col gap-3">
                  {m.grants.map((g) => (
                    <li key={g.code} className="flex flex-col gap-1 border-t pt-2 first:border-t-0 first:pt-0">
                      <Link href={`/rights/${g.code}`} className="text-base font-medium text-primary underline underline-offset-4">
                        {g.name}
                      </Link>
                      <p className="text-base font-bold text-brand-navy">{g.expectedAgorot !== null ? <Money agorot={g.expectedAgorot} /> : <UnknownAmount />}</p>
                      <StatusChip g={g} />
                      {g.unchecked ? <p className="text-sm text-muted-foreground">לא הוזן תלוש לחודש הזה, ולכן אי אפשר לדעת.</p> : null}
                      {g.status === "missing" ? (
                        <p className="text-sm text-muted-foreground">
                          לא מצאנו אותו בתלוש. כדאי <Link href="/money/payslips" className="underline underline-offset-4">לבדוק את התלוש</Link> או לפנות לאגף.
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ol>
      )}

      {sources.length > 0 ? (
        <PageSection title="מקורות רשמיים" className="mt-8">
          <ul className="flex flex-col gap-4">
            {sources.map((s) => (
              <li key={s.code} className="rounded-[12px] bg-card p-4 ring-1 ring-border">
                <p className="mb-1 text-base font-medium">{s.name}</p>
                <SourceCitation url={s.url} title={s.title ?? undefined} fetchedAt={s.fetchedAt ?? new Date()} quote={s.quote} />
              </li>
            ))}
          </ul>
        </PageSection>
      ) : null}
    </>
  );
}
