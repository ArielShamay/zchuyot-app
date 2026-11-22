"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { adminNav, primaryNav, secondaryNav, type NavItem } from "@/config/nav";
import { activeHref } from "./nav-utils";
import { cn } from "@/lib/utils";
import { ThemeToggle } from "./theme-toggle";
import { SignOutButton } from "./sign-out-button";

function Item({ item, active }: { item: NavItem; active: boolean }) {
  const Icon = item.icon;
  const add = item.kind === "add";
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex min-h-12 items-center gap-3 rounded-lg px-3 text-base font-medium transition-colors",
        add
          ? "bg-primary text-primary-foreground hover:bg-primary/90"
          : active
            ? "bg-sidebar-accent text-sidebar-accent-foreground"
            : "text-sidebar-foreground hover:bg-sidebar-accent/60",
      )}
    >
      <Icon className="size-5 shrink-0" aria-hidden="true" />
      {item.label}
    </Link>
  );
}

/** Desktop sidebar, on the start side (right in RTL). Hidden below md. */
export function Sidebar({ showAdmin, userName }: { showAdmin: boolean; userName: string }) {
  const pathname = usePathname();
  // "/more" is a mobile-only page; on desktop its contents are listed in the sidebar.
  const main = primaryNav.filter((i) => i.href !== "/more");
  const all = [...main, ...secondaryNav, ...(showAdmin ? adminNav : [])];
  const active = activeHref(pathname, all);
  return (
    <aside className="fixed inset-y-0 start-0 z-30 hidden w-64 flex-col border-e bg-sidebar md:flex">
      <div className="px-5 py-5 text-2xl font-bold text-primary">זכויות</div>
      <nav aria-label="ניווט ראשי" className="flex-1 overflow-y-auto px-3 pb-4">
        <ul className="flex flex-col gap-1">
          {main.map((i) => (
            <li key={i.href}>
              <Item item={i} active={active === i.href} />
            </li>
          ))}
        </ul>
        <hr className="my-3 border-sidebar-border" />
        <ul className="flex flex-col gap-1">
          {secondaryNav.map((i) => (
            <li key={i.href}>
              <Item item={i} active={active === i.href} />
            </li>
          ))}
        </ul>
        {showAdmin ? (
          <>
            <hr className="my-3 border-sidebar-border" />
            <p className="px-3 pb-1 text-sm text-muted-foreground">ניהול</p>
            <ul className="flex flex-col gap-1">
              {adminNav.map((i) => (
                <li key={i.href}>
                  <Item item={i} active={active === i.href} />
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </nav>
      <div className="flex items-center justify-between gap-1 border-t border-sidebar-border p-3">
        <span className="truncate ps-2 text-sm text-muted-foreground">{userName}</span>
        <div className="flex items-center">
          <ThemeToggle />
          <SignOutButton />
        </div>
      </div>
    </aside>
  );
}
