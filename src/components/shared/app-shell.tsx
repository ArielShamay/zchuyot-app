import Link from "next/link";
import { Plus, Search, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import { BottomNav } from "./bottom-nav";
import { Sidebar } from "./sidebar";
import { DevAdminBanner } from "./dev-admin-banner";
import { TopLinks } from "./top-links";
import { NotificationBell } from "@/components/features/notifications/notification-bell";

type Props = {
  children: ReactNode;
  userName: string;
  showAdmin: boolean;
  devAdmin: boolean;
};

export function AppShell({ children, userName, showAdmin, devAdmin }: Props) {
  const initial = [...userName.trim()][0] ?? "";
  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:start-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-3 focus:text-primary-foreground"
      >
        דילוג לתוכן
      </a>
      <Sidebar showAdmin={showAdmin} userName={userName} />
      <div className="md:ps-28">
        {devAdmin ? <DevAdminBanner /> : null}
        {/* One header for both layouts (the bell is a server component with a test id: render it once). */}
        <header className="flex w-full flex-wrap items-center gap-x-7 gap-y-2 bg-hero px-5 py-4 md:border-b md:bg-background md:px-10 md:py-3.5">
          <Link href="/" className="flex min-h-11 items-center gap-2 text-lg font-bold text-brand-navy md:hidden">
            <span className="flex size-[34px] items-center justify-center rounded-[10px] bg-brand-navy text-brand-navy-foreground">
              <ShieldCheck className="size-5" strokeWidth={2} aria-hidden="true" />
            </span>
            זכויות
          </Link>
          <form
            action="/rights"
            method="get"
            role="search"
            className="relative hidden max-w-[420px] flex-[1_1_280px] items-center md:flex"
          >
            <Search
              className="pointer-events-none absolute start-3.5 size-5 text-muted-foreground"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <input
              type="search"
              name="q"
              aria-label="איתור זכויות"
              placeholder="חיפוש זכויות"
              className="h-[46px] w-full rounded-full border border-input bg-[#FBFBFB] ps-11 pe-4 text-[15px] text-foreground placeholder:text-muted-foreground"
            />
          </form>
          <TopLinks />
          <div className="ms-auto flex items-center gap-3">
            <NotificationBell className="size-11 bg-card text-brand-navy md:size-[46px] md:border md:border-border" />
            <Link
              href="/receipts/new"
              className="hidden h-[46px] items-center gap-2 rounded-full bg-primary px-[22px] text-[15px] font-bold text-primary-foreground transition-colors hover:bg-[#1e4a9a] md:inline-flex"
            >
              <Plus className="size-5" strokeWidth={2.2} aria-hidden="true" />
              הוספת קבלה
            </Link>
            <span
              role="img"
              aria-label={userName}
              className="hidden size-[46px] items-center justify-center rounded-full bg-brand-navy text-base font-bold text-brand-navy-foreground md:flex"
            >
              {initial}
            </span>
          </div>
        </header>
        <main
          id="main"
          tabIndex={-1}
          className="mx-auto w-full max-w-[1220px] px-4 pt-4 pb-28 outline-none md:px-10 md:pt-6 md:pb-12"
        >
          {children}
        </main>
      </div>
      <BottomNav />
    </>
  );
}
