import { ArrowLeft, FileText, PackageCheck, Plus, Scale, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const QUICK_ACTIONS: {
  href: string;
  label: string;
  icon: LucideIcon;
  testId?: string;
}[] = [
  { href: "/receipts/new", label: "הוספת קבלה", icon: Plus, testId: "home-add-receipt" },
  { href: "/submissions", label: "סל ההגשה של החודש", icon: PackageCheck },
  { href: "/money/payslips", label: "העלאת תלוש גמלאות", icon: FileText },
  { href: "/rights", label: "מה מגיע לי?", icon: Scale },
];

type Props = {
  greeting: string;
  /** Status line / welcome text under the H1. */
  children: ReactNode;
  /** White pill chips under the text. */
  chips?: ReactNode;
};

/** Full-bleed hero band: greeting + chips on one side, four quick actions on the other. */
export function HomeHero({ greeting, children, chips }: Props) {
  return (
    <section
      aria-label="פתיחה"
      className={cn(
        // Full-bleed trick: the band's own colour is extended sideways with a clipped spread shadow,
        // so the page shell (max width / padding) stays untouched.
        "relative -mx-4 -mt-4 mb-8 px-4 pt-8 pb-10 md:-mx-10 md:-mt-6 md:mb-10 md:px-10 md:pt-[52px] md:pb-14",
        "surface-hero shadow-[0_0_0_100vmax_#E6F4FC] [clip-path:inset(0_-100vmax)]",
      )}
    >
      <div className="grid items-center gap-7 md:grid-cols-[minmax(0,1fr)_340px] md:gap-10">
        <div>
          <h1 className="text-[32px] leading-tight font-light text-brand-navy md:text-[46px]">
            {greeting}
          </h1>
          {children}
          {chips ? <div className="mt-5 flex flex-wrap gap-2.5">{chips}</div> : null}
        </div>
        <nav aria-label="פעולות מהירות" className="grid grid-cols-2 gap-3 md:grid-cols-1">
          {QUICK_ACTIONS.map(({ href, label, icon: Icon, testId }) => (
            <Link
              key={href}
              href={href}
              data-testid={testId}
              className={cn(
                "group flex min-h-[68px] items-center bg-card text-brand-navy shadow-hero transition-colors hover:bg-accent",
                "max-md:flex-col max-md:justify-center max-md:gap-2 max-md:rounded-[18px] max-md:px-2 max-md:py-4 max-md:text-center",
                "md:gap-3.5 md:rounded-full md:ps-3 md:pe-5",
              )}
            >
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full surface-accent text-primary group-hover:[background:var(--color-card)]">
                <Icon className="size-6" strokeWidth={1.8} aria-hidden="true" />
              </span>
              <span className="text-base font-bold md:flex-1 md:text-[17px]">{label}</span>
              <ArrowLeft
                className="hidden size-5 shrink-0 text-primary md:block ltr:rotate-180"
                aria-hidden="true"
              />
            </Link>
          ))}
        </nav>
      </div>
    </section>
  );
}

export function HeroChip({ dot, children }: { dot: "cyan" | "green"; children: ReactNode }) {
  return (
    <span className="inline-flex h-10 items-center gap-2.5 rounded-full surface-selected px-4 text-base font-semibold text-brand-ink">
      <span
        aria-hidden="true"
        className={cn("size-2.5 rounded-full", dot === "cyan" ? "bg-brand-cyan" : "bg-[#45C18B]")}
      />
      {children}
    </span>
  );
}
