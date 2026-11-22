import { useId, type ReactNode } from "react";
import { cn } from "@/lib/utils";

type PageSectionProps = {
  title: string;
  description?: string;
  /** Element at the end of the heading row (link/button). */
  action?: ReactNode;
  children: ReactNode;
  headingAs?: "h2" | "h3";
  className?: string;
  id?: string;
};

/** Titled content block inside a page (below <PageHeader/>). */
export function PageSection({
  title,
  description,
  action,
  children,
  headingAs: Heading = "h2",
  className,
  id,
}: PageSectionProps) {
  const autoId = useId();
  const headingId = `${id ?? autoId}-heading`;
  return (
    <section id={id} aria-labelledby={headingId} data-slot="page-section" className={cn("mb-8 flex flex-col gap-3", className)}>
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <Heading id={headingId} className="text-xl font-bold text-brand-ink sm:text-2xl">
            {title}
          </Heading>
          {description ? <p className="text-base text-muted-foreground">{description}</p> : null}
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
      {children}
    </section>
  );
}

type StickyActionBarProps = {
  children: ReactNode;
  /** Small line above the buttons, e.g. "צפוי לחזור: 387 ₪". */
  hint?: ReactNode;
  className?: string;
};

/**
 * Bottom action bar for the screen's ONE primary action. Sticks above the mobile bottom nav
 * (4rem + safe area); on md+ it sticks to the viewport bottom. Put it last inside the page.
 */
export function StickyActionBar({ children, hint, className }: StickyActionBarProps) {
  return (
    <div
      data-slot="sticky-action-bar"
      className={cn(
        "sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 -mx-4 mt-6 border-t bg-card/95 px-4 py-3 backdrop-blur md:-mx-8 md:bottom-0 md:px-8",
        className,
      )}
    >
      <div className="mx-auto flex max-w-4xl flex-col gap-2">
        {hint ? <p className="text-center text-sm text-muted-foreground">{hint}</p> : null}
        <div className="flex flex-col gap-2 sm:flex-row sm:justify-end [&>*]:sm:min-w-40">{children}</div>
      </div>
    </div>
  );
}
