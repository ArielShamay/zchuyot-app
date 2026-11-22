"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { primaryNav, railNav, secondaryNav, topLinks } from "@/config/nav";
import { activeHref } from "./nav-utils";
import { cn } from "@/lib/utils";

/** Desktop top-bar shortcut links (primary colored). Hidden below md. */
export function TopLinks() {
  const pathname = usePathname();
  const active = activeHref(pathname, [...primaryNav, ...railNav, ...topLinks, ...secondaryNav]);
  return (
    <nav aria-label="קיצורי דרך" className="hidden md:block">
      <ul className="flex flex-wrap gap-x-6">
        {topLinks.map((i) => (
          <li key={i.href}>
            <Link
              href={i.href}
              aria-current={active === i.href ? "page" : undefined}
              className={cn(
                "inline-flex min-h-11 items-center text-[15px] font-semibold text-primary hover:text-brand-navy",
                active === i.href && "text-brand-navy underline underline-offset-8",
              )}
            >
              {i.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
