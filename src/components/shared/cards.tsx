import { CircleCheck, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Server-compatible presentational cards (no client state). ActionCard lives in ./action-card (client). */

type StatCardProps = {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: LucideIcon;
  /** Makes the whole card a link. */
  href?: string;
  tone?: "default" | "attention" | "success" | "navy";
  /** Extra classes for the value line (e.g. a larger size). */
  valueClassName?: string;
  className?: string;
};

/** A single number with a label ("כסף בדרך: 3,870 ₪"). */
export function StatCard({ label, value, hint, icon: Icon, href, tone = "default", valueClassName, className }: StatCardProps) {
  const navy = tone === "navy";
  const body = (
    <>
      <div className={cn("flex items-center gap-2 text-sm text-muted-foreground", navy && "text-brand-navy-foreground/85")}>
        {Icon ? <Icon className="size-4 shrink-0" aria-hidden="true" /> : null}
        <span>{label}</span>
      </div>
      <div
        className={cn(
          "text-2xl leading-tight font-bold",
          tone === "attention" && "text-attention",
          tone === "success" && "text-success",
          navy && "text-brand-navy-foreground",
          valueClassName,
        )}
      >
        {value}
      </div>
      {hint ? <div className={cn("text-sm text-muted-foreground", navy && "text-brand-navy-foreground/85")}>{hint}</div> : null}
    </>
  );
  const base = cn(
    "flex min-h-12 flex-col gap-1 rounded-xl p-4",
    navy ? "bg-brand-navy text-brand-navy-foreground" : "bg-card ring-1 ring-border",
  );
  if (href) {
    return (
      <Link
        href={href}
        data-slot="stat-card"
        className={cn(base, navy ? "transition-opacity hover:opacity-95" : "transition-colors hover:bg-muted/60", className)}
      >
        {body}
      </Link>
    );
  }
  return (
    <div data-slot="stat-card" className={cn(base, className)}>
      {body}
    </div>
  );
}

type EmptyStateProps = {
  title: string;
  description?: ReactNode;
  icon?: LucideIcon;
  action?: ReactNode;
  className?: string;
};

/** Calm, positive empty state ("אין משימות פתוחות ✓"). */
export function EmptyState({ title, description, icon: Icon = CircleCheck, action, className }: EmptyStateProps) {
  return (
    <div
      data-slot="empty-state"
      className={cn("flex flex-col items-center gap-3 px-4 py-10 text-center", className)}
    >
      <span className="flex size-14 items-center justify-center rounded-xl bg-accent text-primary">
        <Icon className="size-7" aria-hidden="true" />
      </span>
      <p className="text-lg font-bold text-brand-ink">{title}</p>
      {description ? <p className="max-w-prose text-base text-muted-foreground">{description}</p> : null}
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  );
}
