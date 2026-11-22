import {
  CalendarClock,
  ChevronLeft,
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
import { HeroChip, HomeHero } from "@/components/features/home/home-hero";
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
  listClaims,
  listExpenses,
  listPayments,
  listTasks,
} from "@/server/dal";
import { getWhatNeedsMeNow } from "@/server/services/home";
import type { ClaimStatus } from "@/db/schema/domain-enums";
import { requireSession } from "@/server/session";

/** Every claim status except the finished ones (paid, closed). */
const OPEN_CLAIM_STATUSES: ClaimStatus[] = [
  "draft",
  "ready",
  "submitted",
  "in_review",
  "needs_completion",
  "approved",
  "partially_paid",
  "rejected",
  "appealed",
];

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
    openClaims,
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
    listClaims(tenant, { status: OPEN_CLAIM_STATUSES, limit: 500 }),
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

  const hasDeadlines = deadlines.length > 0;
  const soonLimit = addDays(today, 7);

  if (firstRun) {
    return (
      <>
        <HomeHero greeting={greetingFor(israelHour(now), firstName)}>
          <p className="mt-3 max-w-prose text-lg text-brand-ink/80">
            ברוכים הבאים. נכין יחד את הבסיס, ואחר כך המערכת תעבוד בשבילך.
          </p>
        </HomeHero>
        <EmptyState
          icon={Sparkles}
          title="בואו נתחיל בכמה שאלות קצרות"
          description="לוקח כמה דקות. אפשר לדלג על כל שאלה ולחזור אליה אחר כך."
          className="rounded-xl bg-card ring-1 ring-border"
          action={
            <Button asChild size="lg" className="rounded-full">
              <Link href="/onboarding">להתחלה</Link>
            </Button>
          }
        />
      </>
    );
  }

  return (
    <>
      <HomeHero
        greeting={greetingFor(israelHour(now), firstName)}
        chips={
          <>
            {inTransit > 0 ? (
              <HeroChip dot="cyan">
                <Money agorot={inTransit} /> בדרך אליך
              </HeroChip>
            ) : null}
            {openClaims.length > 0 ? (
              <HeroChip dot="green">
                {openClaims.length === 1 ? "בקשה פתוחה אחת" : `${openClaims.length} בקשות פתוחות`}
              </HeroChip>
            ) : null}
          </>
        }
      >
        <p className="mt-3 max-w-prose text-lg text-brand-ink/80" data-testid="home-status">
          {homeStatusLine(actions.length)}
        </p>
      </HomeHero>

      <PageSection
        title="מה דורש אותי עכשיו"
        headingAs="h2"
        className="mb-10"
        action={
          actions.length > shown.length ? (
            <Link
              href="/tasks"
              className="inline-flex min-h-12 items-center text-[15px] font-semibold text-primary underline-offset-4 hover:underline"
              data-testid="home-all-tasks"
            >
              לכל המשימות
            </Link>
          ) : null
        }
      >
        {shown.length === 0 && profile ? (
          <EmptyState
            title="אין משימות פתוחות ✓"
            description="אפשר להמשיך ליום שלך. נעדכן כשיהיה משהו."
            className="rounded-xl bg-card ring-1 ring-border"
          />
        ) : (
          <div className="flex flex-col gap-3">
            {!profile ? (
              <Link
                href="/onboarding"
                data-testid="home-onboarding-nudge"
                className="flex min-h-12 items-center gap-3 rounded-xl bg-card p-4 ring-1 ring-border transition-colors hover:bg-muted/50"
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
            <div className="grid gap-3 md:grid-cols-[repeat(auto-fit,minmax(260px,1fr))] md:gap-5">
              {shown.map((a, i) => (
                <HomeActionCard
                  key={a.id}
                  id={a.id}
                  kind={a.kind}
                  title={a.titleHe}
                  detail={a.bodyHe}
                  link={a.link}
                  attention={a.priority === "high"}
                  primary={i === 0 || a.priority === "high"}
                />
              ))}
            </div>
          </div>
        )}
      </PageSection>

      <div
        className={
          hasDeadlines
            ? "grid items-start gap-5 lg:grid-cols-[3fr_2fr]"
            : "grid gap-5"
        }
      >
        <PageSection title="כסף" headingAs="h2" className="mb-0">
          <div className="grid gap-3 sm:grid-cols-2 sm:gap-5">
            <StatCard
              tone="navy"
              icon={Wallet}
              label="כסף בדרך"
              href="/money"
              className="rounded-xl p-5"
              valueClassName="text-[40px]"
              value={
                inTransit === 0 && inTransitUnknown > 0 ? (
                  <UnknownAmount
                    reason="עדיין לא ידוע"
                    className="text-brand-navy-foreground"
                  />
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
              className="p-5 ring-border"
              valueClassName="text-[32px] text-brand-navy"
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

        {hasDeadlines ? (
          <SectionList title="תאריכים קרובים" headingAs="h2" className="mb-8 gap-3">
            {deadlines.map((d) => (
              <ListRow
                key={d.id}
                title={<span className="font-semibold">{d.title}</span>}
                description={
                  <span className="text-[#727272]">
                    {formatDate(d.date)}
                  </span>
                }
                href={d.href}
                className="min-h-16"
                leading={
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-muted text-brand-navy">
                    <CalendarClock className="size-5" aria-hidden="true" />
                  </span>
                }
                trailing={
                  <DeadlineChip
                    date={d.date}
                    now={now}
                    className={
                      d.date <= soonLimit
                        ? "bg-accent text-accent-foreground ring-0"
                        : "bg-muted text-muted-foreground ring-0"
                    }
                  />
                }
              />
            ))}
          </SectionList>
        ) : null}
      </div>
    </>
  );
}
