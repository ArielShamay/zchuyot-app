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
      className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 backdrop-blur md:hidden"
    >
      <ul className="mx-auto flex max-w-xl items-end justify-around px-1">
        {primaryNav.map((item) => {
          const Icon = item.icon;
          if (item.kind === "add") {
            return (
              <li key={item.href} className="flex flex-1 justify-center">
                <Link
                  href={item.href}
                  aria-label={item.label}
                  className="-mt-6 flex size-16 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg ring-4 ring-background transition-transform active:scale-95"
                >
                  <Icon className="size-8" aria-hidden="true" />
                </Link>
              </li>
            );
          }
          const isActive = active === item.href;
          return (
            <li key={item.href} className="flex-1">
              <Link
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "flex min-h-16 flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-2 text-sm font-medium",
                  isActive ? "text-primary" : "text-muted-foreground",
                )}
              >
                <Icon className="size-6" aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
