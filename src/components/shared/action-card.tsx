"use client";

import { BellRing } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type ActionTarget = {
  label: string;
  href?: string;
  onClick?: () => void;
};

type ActionCardProps = {
  /** A rendered icon element, e.g. `<Wallet />` (components cannot cross the server/client boundary). */
  icon: ReactNode;
  title: string;
  /** One line only. */
  detail?: ReactNode;
  /** The ONE primary action of the card. */
  primaryAction: ActionTarget;
  /** "תזכיר לי מחר" - omit `onSnooze` to hide it. */
  onSnooze?: () => void;
  snoozeLabel?: string;
  /** "attention" = amber accent (needs a look); default is calm. */
  tone?: "default" | "attention";
  headingAs?: "h2" | "h3";
  className?: string;
};

/** Home "what needs me now" card. One primary action, an optional gentle snooze. */
export function ActionCard({
  icon,
  title,
  detail,
  primaryAction,
  onSnooze,
  snoozeLabel = "תזכיר לי מחר",
  tone = "default",
  headingAs: Heading = "h3",
  className,
}: ActionCardProps) {
  return (
    <article
      data-slot="action-card"
      className={cn(
        "flex flex-col gap-3 rounded-xl bg-card p-4 ring-1 ring-border",
        tone === "attention" && "border-s-4 border-s-attention",
        className,
      )}
    >
      <div className="flex items-start gap-3">
        <span
          className={cn(
            "flex size-11 shrink-0 items-center justify-center rounded-full",
            tone === "attention" ? "surface-attention-soft text-attention-soft-foreground" : "surface-accent text-accent-foreground",
          )}
        >
          <span aria-hidden="true" className="[&>svg]:size-6">{icon}</span>
        </span>
        <div className="min-w-0 flex-1">
          <Heading className="text-lg leading-snug font-bold text-brand-ink">{title}</Heading>
          {detail ? <p className="mt-0.5 text-base text-muted-foreground">{detail}</p> : null}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {primaryAction.href ? (
          <Button asChild size="lg" className="flex-1 sm:flex-none">
            <Link href={primaryAction.href}>{primaryAction.label}</Link>
          </Button>
        ) : (
          <Button size="lg" className="flex-1 sm:flex-none" onClick={primaryAction.onClick}>
            {primaryAction.label}
          </Button>
        )}
        {onSnooze ? (
          <Button variant="ghost" onClick={onSnooze}>
            <BellRing aria-hidden="true" />
            {snoozeLabel}
          </Button>
        ) : null}
      </div>
    </article>
  );
}
