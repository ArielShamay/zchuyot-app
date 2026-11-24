import { CalendarClock } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { formatDate, formatRelativeDays, percentOf, relativeDays, toDate, toISODate, type DateLike } from "./format";
import { Money, UnknownAmount } from "./money";

type ProgressStepsProps = {
  /** 1-based current step. */
  current: number;
  total: number;
  /** Optional step titles; the current one is shown under the bar. */
  labels?: string[];
  className?: string;
};

/** Wizard progress: "שלב 2 מתוך 4" + segmented bar. Accessible progressbar. */
export function ProgressSteps({ current, total, labels, className }: ProgressStepsProps) {
  const text = `שלב ${current} מתוך ${total}`;
  const title = labels?.[current - 1];
  return (
    <div data-slot="progress-steps" className={cn("flex flex-col gap-2", className)}>
      <p className="text-sm font-medium text-muted-foreground">
        {text}
        {title ? <span className="text-foreground"> · {title}</span> : null}
      </p>
      <div
        role="progressbar"
        aria-label="התקדמות באשף"
        aria-valuemin={1}
        aria-valuemax={total}
        aria-valuenow={current}
        aria-valuetext={title ? `${text}: ${title}` : text}
        className="flex gap-1.5"
      >
        {Array.from({ length: total }, (_, i) => (
          <span
            key={i}
            aria-hidden="true"
            className={cn("h-2 flex-1 rounded-full", i < current ? "bg-primary" : "bg-muted")}
          />
        ))}
      </div>
    </div>
  );
}

type CapMeterProps = {
  /** Used amount (agorot by default). */
  used: number;
  /** Annual cap. null = the official source does not publish it. */
  cap: number | null;
  label: string;
  /** Custom number formatting (e.g. sessions). Default: ILS from agorot. */
  format?: (n: number) => ReactNode;
  /** Plain-text version of `format` for assistive tech. Required when `format` returns non-text. */
  formatText?: (n: number) => string;
  className?: string;
};

/** Annual cap utilisation. Amber (not red) when close to / at the cap. */
export function CapMeter({ used, cap, label, format, formatText, className }: CapMeterProps) {
  const fmt = format ?? ((n: number) => <Money agorot={n} />);
  const fmtText =
    formatText ??
    ((n: number) => new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS", maximumFractionDigits: 2 }).format(n / 100));
  if (cap === null || cap <= 0) {
    return (
      <div data-slot="cap-meter" className={cn("flex flex-col gap-1", className)}>
        <p className="text-base font-medium">{label}</p>
        <p className="text-sm text-muted-foreground">
          נוצלו {fmt(used)} · <UnknownAmount reason="התקרה לא פורסמה באתר הרשמי" />
        </p>
      </div>
    );
  }
  const pct = percentOf(used, cap);
  const reached = used >= cap;
  const near = pct >= 80;
  const remaining = Math.max(0, cap - used);
  const valueText = `${fmtText(used)} מתוך ${fmtText(cap)} (${pct}%)`;
  return (
    <div data-slot="cap-meter" className={cn("flex flex-col gap-2", className)}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-base font-medium">{label}</p>
        <p className="text-sm text-muted-foreground">
          {fmt(used)} מתוך {fmt(cap)}
        </p>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-valuetext={valueText}
        className="h-3 w-full overflow-hidden rounded-full bg-muted"
      >
        <div
          className={cn("h-full rounded-full transition-[width]", near ? "bg-attention" : "bg-primary")}
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className={cn("text-sm", near ? "font-medium text-attention" : "text-muted-foreground")}>
        {reached ? "התקרה נוצלה" : <>נותרו {fmt(remaining)}</>}
      </p>
    </div>
  );
}

type DeadlineChipProps = {
  date: DateLike;
  /** Reference "today" (tests / SSR stability). */
  now?: DateLike;
  /** Text before the relative label, e.g. "דדליין:". */
  prefix?: string;
  /**
   * Colour: "auto" (default) = soft amber within a week or when passed, otherwise neutral. "accent" / "neutral" force a
   * colour (the home "upcoming dates" list uses accent for near dates). Surfaces can't be overridden via className.
   */
  tone?: "auto" | "accent" | "neutral";
  className?: string;
};

/** Relative Hebrew deadline: "בעוד 7 ימים". Amber within a week or when passed; the date is in the title and for screen readers. */
export function DeadlineChip({ date, now, prefix, tone = "auto", className }: DeadlineChipProps) {
  const days = relativeDays(date, now);
  const soon = days <= 7;
  const look =
    tone === "accent"
      ? "surface-accent text-accent-foreground"
      : tone === "neutral" || !soon
        ? "bg-muted text-foreground ring-1 ring-border"
        : "surface-attention-soft text-attention-soft-foreground";
  const relative = formatRelativeDays(date, now);
  const absolute = formatDate(date);
  return (
    <time
      data-slot="deadline-chip"
      dateTime={toISODate(toDate(date))}
      title={absolute}
      suppressHydrationWarning
      className={cn(
        "inline-flex min-h-7 w-fit items-center gap-1.5 rounded-full px-3 py-0.5 text-sm font-medium whitespace-nowrap",
        look,
        className,
      )}
    >
      <CalendarClock className="size-4 shrink-0" aria-hidden="true" />
      {prefix ? <span>{prefix}</span> : null}
      <span>{relative}</span>
      <span className="sr-only"> ({absolute})</span>
    </time>
  );
}
