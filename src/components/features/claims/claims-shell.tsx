"use client";

import { LayoutGrid, ListFilter, PackageCheck, Plus, Table2 } from "lucide-react";
import Link from "next/link";
import { useId, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

type View = "table" | "board";

const VIEWS: { value: View; label: string; icon: typeof Table2 }[] = [
  { value: "table", label: "טבלה", icon: Table2 },
  { value: "board", label: "לוח", icon: LayoutGrid },
];

const PILL =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-5 text-base font-semibold whitespace-nowrap outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50";

/**
 * Header of the claims list + the filter-form reveal + the table/board switch.
 * The (server-rendered) filter form and list come in as children, so they keep working without extra JS.
 */
export function ClaimsShell({
  filterForm,
  newClaimHref,
  children,
}: {
  /** The existing GET filter form (null when there are no claims at all). */
  filterForm: ReactNode;
  newClaimHref: string;
  children: ReactNode;
}) {
  const [view, setView] = useState<View>("table");
  const [filterOpen, setFilterOpen] = useState(true);
  const filterId = useId();
  const groupName = useId();
  return (
    <>
      <header className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <h1 className="text-[28px] leading-tight font-light tracking-tight text-brand-navy sm:text-[34px]">בקשות</h1>
          <p className="mt-2 max-w-prose text-base text-muted-foreground">כל הבקשות במקום אחד, לפי שלב.</p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <div role="radiogroup" aria-label="תצוגה" className="inline-flex gap-1 rounded-full bg-muted p-1">
            {VIEWS.map(({ value, label, icon: Icon }) => (
              <label
                key={value}
                className={cn(
                  PILL,
                  "cursor-pointer has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50",
                  view === value ? "surface-selected font-bold text-brand-navy" : "text-muted-foreground hover:bg-background",
                )}
              >
                <input
                  type="radio"
                  name={groupName}
                  value={value}
                  checked={view === value}
                  onChange={() => setView(value)}
                  className="sr-only"
                />
                <Icon className="size-[18px]" strokeWidth={1.8} aria-hidden="true" />
                {label}
              </label>
            ))}
          </div>
          {filterForm ? (
            <button
              type="button"
              aria-expanded={filterOpen}
              aria-controls={filterId}
              onClick={() => setFilterOpen((o) => !o)}
              className={cn(PILL, "bg-background text-primary ring-1 ring-primary hover:bg-secondary")}
            >
              <ListFilter className="size-[18px]" strokeWidth={1.8} aria-hidden="true" />
              סינון
            </button>
          ) : null}
          <Link href={newClaimHref} className={cn(PILL, "bg-primary text-primary-foreground hover:bg-primary/90")}>
            <Plus className="size-[18px]" strokeWidth={1.8} aria-hidden="true" />
            בקשה חדשה
          </Link>
          <Link href="/submissions" className={cn(PILL, "text-primary hover:bg-secondary")}>
            <PackageCheck className="size-[18px]" strokeWidth={1.8} aria-hidden="true" />
            סל הגשה חודשי
          </Link>
        </div>
      </header>

      {filterForm ? (
        <div id={filterId} hidden={!filterOpen}>
          {filterForm}
        </div>
      ) : null}

      {view === "board" ? (
        <p role="status" className="mb-6 rounded-xl bg-muted px-4 py-3 text-base text-muted-foreground">
          תצוגת הלוח עוד בדרך. בינתיים אפשר לעבור חזרה לטבלה.
        </p>
      ) : null}
      <div hidden={view === "board"}>{children}</div>
    </>
  );
}
