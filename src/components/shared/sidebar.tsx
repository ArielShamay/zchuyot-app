"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { adminNav, primaryNav, railNav, secondaryNav, topLinks, type NavItem } from "@/config/nav";
import { activeHref } from "./nav-utils";
import { cn } from "@/lib/utils";
import { SignOutButton } from "./sign-out-button";

const railFocus = "focus-visible:outline-sidebar-ring";
const railGhost =
  "text-rail-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground focus-visible:ring-0";

function RailItem({ item, active }: { item: NavItem; active: boolean }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-[14px] px-1 py-1 text-center text-[13px] leading-tight font-semibold transition-colors",
        railFocus,
        active
          ? "bg-sidebar-accent text-sidebar-accent-foreground"
          : "text-rail-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
      )}
    >
      <Icon className="size-[26px] shrink-0" strokeWidth={1.6} aria-hidden="true" />
      <span>{item.label}</span>
    </Link>
  );
}

/** Desktop rail, 112px wide on the start side (right in RTL). Hidden below md. */
export function Sidebar({ showAdmin, userName }: { showAdmin: boolean; userName: string }) {
  const pathname = usePathname();
  // Every destination stays reachable: rail + top-bar shortcuts + the central "add" action (in the top bar).
  const all = [...primaryNav, ...railNav, ...topLinks, ...secondaryNav, ...(showAdmin ? adminNav : [])];
  const active = activeHref(pathname, all);
  return (
    <aside className="fixed inset-y-0 start-0 z-30 hidden w-28 flex-col bg-linear-to-b from-rail-from to-rail-to px-2.5 py-3 text-rail-foreground md:flex">
      <Link
        href="/"
        className={cn("flex flex-col items-center gap-1 rounded-[14px] pt-0 pb-2 text-white", railFocus)}
      >
        <span className="flex size-12 items-center justify-center rounded-[14px] bg-brand-cyan text-[#0b1155]">
          <ShieldCheck className="size-7" strokeWidth={2} aria-hidden="true" />
        </span>
        <span className="text-lg font-bold tracking-wide">זכויות</span>
      </Link>
      <nav aria-label="ניווט ראשי" className="min-h-0 flex-1 overflow-y-auto">
        <ul className="flex flex-col gap-0.5">
          {railNav.map((i) => (
            <li key={i.href}>
              <RailItem item={i} active={active === i.href} />
            </li>
          ))}
        </ul>
        {showAdmin ? (
          <>
            <hr className="my-3 border-sidebar-border" />
            <p className="px-1 pb-1 text-center text-[13px] font-semibold">ניהול</p>
            <ul className="flex flex-col gap-1">
              {adminNav.map((i) => (
                <li key={i.href}>
                  <RailItem item={i} active={active === i.href} />
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </nav>
      <div className="flex flex-col items-center gap-0.5 border-t border-sidebar-border pt-2">
        <span className="max-w-full truncate px-1 text-xs">{userName}</span>
        <SignOutButton
          className={cn("h-auto min-h-11 w-full flex-col gap-0.5 rounded-[14px] px-1 py-1 text-[13px] font-semibold", railGhost, railFocus)}
        />
      </div>
    </aside>
  );
}
