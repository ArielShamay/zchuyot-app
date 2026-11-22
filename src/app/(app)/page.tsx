import {
  CalendarClock,
  ChevronLeft,
  Plus,
  Sparkles,
  Wallet,
} from "lucide-react";
import { cookies } from "next/headers";
import Link from "next/link";
import {
  DeadlineChip,
  EmptyState,
  ListRow,
  Money,
  PageSection,
  SectionList,
  StatCard,
  UnknownAmount,
  formatDate,
} from "@/components/shared";
import { Button } from "@/components/ui/button";
import { HomeActionCard } from "@/components/features/home/home-action-card";
import {
  SNOOZE_COOKIE,
  isSnoozed,
  parseSnoozeCookie,
} from "@/components/features/home/snooze";
import {
  HOME_MAX_CARDS,
  greetingFor,
  homeStatusLine,
} from "@/components/features/home/status-line";
import { addDays, todayIso } from "@/lib/engines";
import {
  getEligibilityProfile,
  getYearSummary,
  listExpenses,
  listPayments,
  listTasks,
} from "@/server/dal";
import { getWhatNeedsMeNow } from "@/server/services/home";
import { requireSession } from "@/server/session";

export const metadata = { title: "בית" };

function israelHour(now: Date): number {
  return (
    Number(
      new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Jerusalem",
        hour: "2-digit",
        hour12: false,
      }).format(now),
    ) % 24
  );
}

export default async function HomePage() {
  const { tenant, user } = await requireSession();
  const now = new Date();
  const today = todayIso(now);
  const year = Number(today.slice(0, 4));
  const snoozed = parseSnoozeCookie(
    (await cookies()).get(SNOOZE_COOKIE)?.value,
    today,
  );

  const [
    profile,
    anyExpense,
    rawActions,
    summaryNow,
    summaryPrev,
    payments,
    tasks,
  ] = await Promise.all([
    getEligibilityProfile(tenant),
    listExpenses(tenant, { limit: 1 }),
    getWhatNeedsMeNow(tenant, now, 12),
    getYearSummary(tenant, year),
    getYearSummary(tenant, year - 1),
    listPayments(tenant, { limit: 20 }),
    listTasks(tenant, {
      status: ["open", "snoozed"],
      dueOnOrBefore: addDays(today, 30),
      limit: 20,
    }),
  ]);

  const firstRun = !profile && anyExpense.length === 0;
  const actions = rawActions.filter((a) => !isSnoozed(snoozed, a.id, today));
  const shown = actions.slice(0, HOME_MAX_CARDS);
  const firstName = user.name.trim().split(/\s+/)[0] ?? "";

  const inTransit = summaryNow.inTransitAgorot + summaryPrev.inTransitAgorot;
  const inTransitUnknown =
    summaryNow.inTransitUnknownCount + summaryPrev.inTransitUnknownCount;
  const lastPayment =
    payments.find((p) => p.allocatedAgorot > 0) ?? payments[0] ?? null;

  const deadlines = [
    ...tasks
      .filter((t) => t.dueOn && !isSnoozed(snoozed, `task:${t.id}`, today))
      .map((t) => ({
        id: `task:${t.id}`,
        key: t.systemKey ?? undefined,
        title: t.title,
        date: t.dueOn as string,
        href: "/tasks",
      })),
    ...actions
      .filter((a) => a.dueOn && a.kind !== "task")
      .map((a) => ({
        id: a.id,
        key: a.key,
        title: a.titleHe,
        date: a.dueOn as string,
        href: a.link,
      })),
  ]
    .filter(
      (d, i, all) =>
        d.date >= today &&
        all.findIndex((x) => (d.key ? x.key === d.key : x.id === d.id)) === i,
    )
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 4);

  if (firstRun) {
    return (
      <>
        <header className="mb-6">
          <h1 className="text-2xl font-bold sm:text-3xl">
            {greetingFor(israelHour(now), firstName)}
          </h1>
          <p className="mt-2 max-w-prose text-base text-muted-foreground">
            ברוכים הבאים. נכין יחד את הבסיס, ואחר כך המערכת תעבוד בשבילך.
          </p>
        </header>
        <EmptyState
          icon={Sparkles}
          title="בואו נתחיל בכמה שאלות קצרות"
          description="לוקח כמה דקות. אפשר לדלג על כל שאלה ולחזור אליה אחר כך."
          action={
            <Button asChild size="lg">
              <Link href="/onboarding">להתחלה</Link>
            </Button>
          }
        />
        <div className="mt-6 flex justify-center">
          <Button asChild variant="outline" size="lg">
            <Link href="/receipts/new">
              <Plus aria-hidden="true" />
              הוספת קבלה
            </Link>
          </Button>
        </div>
      </>
    );
  }

  return (
    <>
      <header className="mb-6">
        <h1 className="text-2xl font-bold leading-tight sm:text-3xl">
          {greetingFor(israelHour(now), firstName)}
        </h1>
        <p
          className="mt-2 max-w-prose text-base text-muted-foreground"
          data-testid="home-status"
        >
          {homeStatusLine(actions.length)}
        </p>
      </header>

      <Button asChild size="lg" className="mb-8 w-full sm:w-auto">
        <Link href="/receipts/new" data-testid="home-add-receipt">
          <Plus aria-hidden="true" />
          הוספת קבלה
        </Link>
      </Button>

      <PageSection title="מה דורש אותי עכשיו" headingAs="h2">
        {shown.length === 0 && profile ? (
          <EmptyState
            title="אין משימות פתוחות ✓"
            description="אפשר להמשיך ליום שלך. נעדכן כשיהיה משהו."
            className="rounded-xl bg-card ring-1 ring-foreground/10"
          />
        ) : (
          <div className="flex flex-col gap-3">
            {!profile ? (
              <Link
                href="/onboarding"
                data-testid="home-onboarding-nudge"
                className="flex min-h-12 items-center gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10 transition-colors hover:bg-muted/50"
              >
                <Sparkles
                  className="size-6 shrink-0 text-primary"
                  aria-hidden="true"
                />
                <span className="flex-1 text-base">
                  כדי שנוכל להראות לך מה מגיע לך — 2 דקות של שאלות
                </span>
                <ChevronLeft
                  className="size-5 shrink-0 text-muted-foreground rtl:rotate-0 ltr:rotate-180"
                  aria-hidden="true"
                />
              </Link>
            ) : null}
            {shown.map((a) => (
              <HomeActionCard
                key={a.id}
                id={a.id}
                kind={a.kind}
                title={a.titleHe}
                detail={a.bodyHe}
                link={a.link}
                attention={a.priority === "high"}
              />
            ))}
            {actions.length > shown.length ? (
              <p className="px-1 text-base">
                <Link
                  href="/tasks"
                  className="inline-flex min-h-12 items-center text-muted-foreground underline underline-offset-4"
                  data-testid="home-all-tasks"
                >
                  לכל המשימות
                </Link>
              </p>
            ) : null}
          </div>
        )}
      </PageSection>

      <PageSection title="כסף" headingAs="h2">
        <div className="grid gap-3 sm:grid-cols-2">
          <StatCard
            icon={Wallet}
            label="כסף בדרך"
            href="/money"
            value={
              inTransit === 0 && inTransitUnknown > 0 ? (
                <UnknownAmount reason="עדיין לא ידוע" />
              ) : (
                <Money agorot={inTransit} />
              )
            }
            hint={
              inTransitUnknown > 0
                ? `ועוד ${inTransitUnknown} בקשות שעדיין אין להן הערכה`
                : "מבקשות שהוגשו ועוד לא שולמו"
            }
          />
          <StatCard
            label="נכנס לאחרונה"
            href="/money"
            value={
              lastPayment ? (
                <Money agorot={lastPayment.amountAgorot} />
              ) : (
                "עדיין לא נכנס"
              )
            }
            hint={
              lastPayment
                ? `ב־${formatDate(lastPayment.receivedOn)}${lastPayment.allocatedAgorot > 0 ? "" : " (עוד לא שויך)"}`
                : "כשיגיע תשלום נציג אותו כאן"
            }
          />
        </div>
      </PageSection>

      {deadlines.length > 0 ? (
        <SectionList title="תאריכים קרובים" headingAs="h2" className="mb-8">
          {deadlines.map((d) => (
            <ListRow
              key={d.id}
              icon={CalendarClock}
              title={d.title}
              description={formatDate(d.date)}
              href={d.href}
              trailing={<DeadlineChip date={d.date} now={now} />}
            />
          ))}
        </SectionList>
      ) : null}
    </>
  );
}
