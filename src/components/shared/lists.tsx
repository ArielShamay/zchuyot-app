import { ChevronLeft, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type SectionListProps = {
  title?: string;
  description?: string;
  /** Element at the end of the title row, e.g. a "הכול" link. */
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  headingAs?: "h2" | "h3";
};

/** Titled card containing ListRow children, separated by thin dividers. */
export function SectionList({
  title,
  description,
  action,
  children,
  className,
  headingAs: Heading = "h2",
}: SectionListProps) {
  return (
    <section data-slot="section-list" className={cn("flex flex-col gap-2", className)}>
      {title || action ? (
        <div className="flex items-end justify-between gap-3 px-1">
          <div>
            {title ? <Heading className="text-xl font-bold text-brand-ink sm:text-2xl">{title}</Heading> : null}
            {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
          </div>
          {action}
        </div>
      ) : null}
      <ul className="divide-y overflow-hidden rounded-xl bg-card ring-1 ring-border">{children}</ul>
    </section>
  );
}

type ListRowProps = {
  title: ReactNode;
  description?: ReactNode;
  /** Leading icon (inside a soft circle). */
  icon?: LucideIcon;
  /** Custom leading element (overrides `icon`). */
  leading?: ReactNode;
  /** Content before the chevron: amount, badge... */
  trailing?: ReactNode;
  /** Makes the row a link. */
  href?: string;
  /** Makes the row a button. */
  onClick?: () => void;
  /** Show the chevron. Default: true when tappable. */
  chevron?: boolean;
  className?: string;
};

/** Tappable list row, min 56px high, chevron on the end side (RTL-aware). */
export function ListRow({
  title,
  description,
  icon: Icon,
  leading,
  trailing,
  href,
  onClick,
  chevron,
  className,
}: ListRowProps) {
  const tappable = Boolean(href || onClick);
  const showChevron = chevron ?? tappable;
  const inner = (
    <>
      {leading ?? (Icon ? (
        <span className="flex size-12 shrink-0 items-center justify-center rounded-xl surface-accent text-primary">
          <Icon className="size-6" aria-hidden="true" />
        </span>
      ) : null)}
      <span className="flex min-w-0 flex-1 flex-col text-start">
        <span className="text-base font-semibold">{title}</span>
        {description ? <span className="text-sm text-muted-foreground">{description}</span> : null}
      </span>
      {trailing ? <span className="flex shrink-0 items-center gap-2 text-base">{trailing}</span> : null}
      {showChevron ? (
        <ChevronLeft className="size-5 shrink-0 text-muted-foreground ltr:rotate-180" aria-hidden="true" />
      ) : null}
    </>
  );
  const rowClass = cn(
    "flex min-h-16 w-full items-center gap-3 px-4 py-3 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset",
    tappable && "transition-colors hover:bg-muted/60 active:bg-muted",
    className,
  );
  return (
    <li data-slot="list-row">
      {href ? (
        <Link href={href} className={rowClass}>
          {inner}
        </Link>
      ) : onClick ? (
        <button type="button" onClick={onClick} className={cn(rowClass, "text-start")}>
          {inner}
        </button>
      ) : (
        <div className={rowClass}>{inner}</div>
      )}
    </li>
  );
}

export type TimelineEvent = {
  id: string;
  title: string;
  /** ISO date or Date; rendered by the caller via `meta` if you want custom text. */
  meta?: ReactNode;
  detail?: ReactNode;
  /** done (default), current (highlighted) or upcoming (dimmed, e.g. "expected in payslip"). */
  state?: "done" | "current" | "upcoming" | "attention";
  icon?: LucideIcon;
};

const stateLabel: Record<NonNullable<TimelineEvent["state"]>, string> = {
  done: "הושלם",
  current: "השלב הנוכחי",
  upcoming: "בהמשך",
  attention: "דורש תשומת לב",
};

/** Claim timeline (הוגשה, בטיפול, השלמה, תשלום 1...). Ordered list, newest/oldest as given. */
export function Timeline({ events, className }: { events: TimelineEvent[]; className?: string }) {
  return (
    <ol data-slot="timeline" className={cn("flex flex-col", className)}>
      {events.map((ev, i) => {
        const state = ev.state ?? "done";
        const Icon = ev.icon;
        const last = i === events.length - 1;
        return (
          <li key={ev.id} className="relative flex gap-3 pb-5 last:pb-0">
            {!last ? (
              <span aria-hidden="true" className="absolute start-[15px] top-8 bottom-0 w-0.5 bg-border" />
            ) : null}
            <span
              aria-hidden="true"
              className={cn(
                "z-10 flex size-8 shrink-0 items-center justify-center rounded-full ring-4 ring-background",
                state === "done" && "surface-success-soft text-success",
                state === "current" && "bg-primary text-primary-foreground",
                state === "attention" && "surface-attention-soft text-attention-soft-foreground",
                state === "upcoming" && "border-2 border-dashed border-input bg-background text-muted-foreground",
              )}
            >
              {Icon ? <Icon className="size-4" /> : <span className="size-2 rounded-full bg-current" />}
            </span>
            <div className={cn("min-w-0 flex-1 pt-0.5", state === "upcoming" && "text-muted-foreground")}>
              <p className="text-base font-semibold">
                {ev.title}
                <span className="sr-only"> ({stateLabel[state]})</span>
              </p>
              {ev.meta ? <p className="text-sm text-muted-foreground">{ev.meta}</p> : null}
              {ev.detail ? <p className="mt-1 text-base">{ev.detail}</p> : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
