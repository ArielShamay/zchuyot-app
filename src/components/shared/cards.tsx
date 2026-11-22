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
  tone?: "default" | "attention" | "success";
  className?: string;
};

/** A single number with a label ("כסף בדרך: 3,870 ₪"). */
export function StatCard({ label, value, hint, icon: Icon, href, tone = "default", className }: StatCardProps) {
  const body = (
    <>
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        {Icon ? <Icon className="size-4 shrink-0" aria-hidden="true" /> : null}
        <span>{label}</span>
      </div>
      <div
        className={cn(
          "text-2xl leading-tight font-bold",
          tone === "attention" && "text-attention",
          tone === "success" && "text-success",
        )}
      >
        {value}
      </div>
      {hint ? <div className="text-sm text-muted-foreground">{hint}</div> : null}
    </>
  );
  const base = "flex min-h-12 flex-col gap-1 rounded-xl bg-card p-4 ring-1 ring-foreground/10";
  if (href) {
    return (
      <Link
        href={href}
        data-slot="stat-card"
        className={cn(base, "transition-colors hover:bg-muted/60", className)}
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
      <span className="flex size-14 items-center justify-center rounded-full bg-success-soft text-success">
        <Icon className="size-7" aria-hidden="true" />
      </span>
      <p className="text-lg font-semibold">{title}</p>
      {description ? <p className="max-w-prose text-base text-muted-foreground">{description}</p> : null}
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  );
}
