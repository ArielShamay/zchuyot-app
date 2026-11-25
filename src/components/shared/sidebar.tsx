"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Settings, ShieldCheck } from "lucide-react";
import { adminGroup, moreNav, primaryNav, sidebarGroups, type NavGroup, type NavItem } from "@/config/nav";
import { activeHref } from "./nav-utils";
import { APP_NAME } from "@/config/app";
import { cn } from "@/lib/utils";
import { SignOutButton } from "./sign-out-button";

/** Focus ring on the dark panel (docs/design/update-02-sidebar-and-gradients.md). */
const focusRing = "outline-none focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#00AAE0]";

function MenuItem({ item, active }: { item: NavItem; active: boolean }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-[42px] items-center gap-3 rounded-[21px] px-3.5 text-[15px] transition-colors",
        focusRing,
        active ? "surface-nav-active font-bold text-[#283194]" : "font-normal text-[#E3E7FF] hover:bg-white/8",
      )}
    >
      <Icon className="size-5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
      <span className="truncate">{item.label}</span>
    </Link>
  );
}

function MenuGroup({ group, active }: { group: NavGroup; active: string | null }) {
  return (
    <>
      <p className="px-3 pt-4 pb-1.5 text-xs font-semibold text-[#C3CDF5]">{group.title}</p>
      <ul className="flex flex-col gap-0.5">
        {group.items.map((i) => (
          <li key={i.href}>
            <MenuItem item={i} active={active === i.href} />
          </li>
        ))}
      </ul>
    </>
  );
}

/**
 * Desktop floating side menu: a 256px navy panel on the start side (right in RTL), sticky with internal scrolling.
 * Hidden below md (mobile keeps the bottom bar).
 */
export function Sidebar({
  showAdmin,
  userName,
  roleLabel,
}: {
  showAdmin: boolean;
  userName: string;
  roleLabel: string;
}) {
  const pathname = usePathname();
  const groups = showAdmin ? [...sidebarGroups, adminGroup] : sidebarGroups;
  // Active item: longest matching prefix over every destination (also /more pages such as /settings).
  const active = activeHref(pathname, [...primaryNav, ...moreNav, ...groups.flatMap((g) => g.items)]);
  const initial = [...userName.trim()][0] ?? "";
  return (
    <aside className="surface-sidebar sticky top-4 m-4 me-0 hidden h-[calc(100dvh-32px)] w-64 shrink-0 flex-col rounded-[22px] px-3.5 py-5 text-white shadow-[0_12px_32px_rgba(16,44,104,.22),inset_0_1px_0_rgba(255,255,255,.10)] md:flex print:hidden">
      <Link href="/" className={cn("flex items-center gap-2.5 rounded-[14px] px-2 pb-1", focusRing)}>
        <span className="surface-logo flex size-[38px] items-center justify-center rounded-[12px] text-[#0B1155]">
          <ShieldCheck className="size-[22px]" strokeWidth={2} aria-hidden="true" />
        </span>
        <span className="text-xl font-bold">{APP_NAME}</span>
      </Link>
      <nav aria-label="ניווט ראשי" className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1 pb-3 [scrollbar-color:rgba(255,255,255,.28)_transparent] [scrollbar-width:thin]">
        {groups.map((g) => (
          <MenuGroup key={g.title} group={g} active={active} />
        ))}
      </nav>
      <div className="mt-auto flex items-center gap-2.5 rounded-2xl bg-[rgba(11,17,85,.36)] p-2.5 shadow-[inset_0_0_0_1px_rgba(255,255,255,.10)]">
        <span
          aria-hidden="true"
          className="flex size-[38px] shrink-0 items-center justify-center rounded-full bg-white font-bold text-[#283194]"
        >
          {initial}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-[15px] font-semibold">{userName}</span>
          <span className="truncate text-[13px] text-[#C9D0F5]">{roleLabel}</span>
        </span>
        <Link
          href="/settings"
          aria-label="הגדרות"
          title="הגדרות"
          aria-current={active === "/settings" ? "page" : undefined}
          className={cn(
            "flex size-9 shrink-0 items-center justify-center rounded-full text-[#E3E7FF] hover:bg-white/8",
            focusRing,
          )}
        >
          <Settings className="size-5" strokeWidth={1.8} aria-hidden="true" />
        </Link>
        <SignOutButton
          iconOnly
          className={cn("size-9 shrink-0 rounded-full p-0 text-[#E3E7FF] hover:bg-white/8 hover:text-white", focusRing)}
        />
      </div>
    </aside>
  );
}
