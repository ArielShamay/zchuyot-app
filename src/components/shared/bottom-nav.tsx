"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { primaryNav } from "@/config/nav";
import { activeHref } from "./nav-utils";
import { cn } from "@/lib/utils";

/** Mobile bottom navigation: 4 tabs + central "＋" action. Hidden on md+. */
export function BottomNav() {
  const pathname = usePathname();
  const active = activeHref(pathname, primaryNav);
  return (
    <nav
      aria-label="ניווט ראשי"
      className="pb-safe fixed inset-x-0 bottom-0 z-40 bg-card shadow-bottom-nav md:hidden"
    >
      <ul className="mx-auto grid h-[84px] max-w-xl grid-cols-5 items-center px-1.5 pb-2.5">
        {primaryNav.map((item) => {
          const Icon = item.icon;
          if (item.kind === "add") {
            return (
              <li key={item.href} className="flex justify-center">
                <Link
                  href={item.href}
                  aria-label={item.label}
                  className="-mt-[26px] flex size-[60px] items-center justify-center rounded-full surface-primary text-primary-foreground [box-shadow:var(--shadow-fab),inset_0_1px_0_rgba(255,255,255,.18)] transition-transform active:scale-95"
                >
                  <Icon className="size-7" strokeWidth={2.2} aria-hidden="true" />
                </Link>
              </li>
            );
          }
          const isActive = active === item.href;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "flex min-h-14 flex-col items-center justify-center gap-1 rounded-lg px-1 text-xs",
                  isActive ? "font-bold text-brand-navy" : "font-semibold text-muted-foreground",
                )}
              >
                <Icon className="size-6" strokeWidth={1.8} aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
