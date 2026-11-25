import Link from "next/link";
import { Search, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import { BottomNav } from "./bottom-nav";
import { Sidebar } from "./sidebar";
import { DevAdminBanner } from "./dev-admin-banner";
import { NotificationBell } from "@/components/features/notifications/notification-bell";
import { APP_NAME } from "@/config/app";

type Props = {
  children: ReactNode;
  userName: string;
  /** Shown under the name in the side-menu user card ("בעלים" / "עוזר"). */
  roleLabel: string;
  showAdmin: boolean;
  devAdmin: boolean;
};

export function AppShell({ children, userName, roleLabel, showAdmin, devAdmin }: Props) {
  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:start-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-3 focus:text-primary-foreground"
      >
        דילוג לתוכן
      </a>
      {/* Desktop: floating side menu + white content panel on a subtle canvas. Mobile: full-width content. */}
      <div className="flex min-h-dvh items-start md:surface-canvas">
        <Sidebar showAdmin={showAdmin} userName={userName} roleLabel={roleLabel} />
        <div className="min-w-0 flex-1 md:m-4 md:overflow-clip md:rounded-[22px] md:bg-background md:shadow-[0_4px_18px_rgba(16,44,104,.06)]">
          {devAdmin ? <DevAdminBanner /> : null}
          {/* One header for both layouts (the bell is a server component with a test id: render it once). */}
          <header className="flex w-full flex-wrap items-center gap-x-7 gap-y-2 surface-hero px-5 py-4 md:border-b md:[background:var(--color-background)] md:px-10 md:py-3.5">
            <Link href="/" className="flex min-h-11 items-center gap-2 text-lg font-bold text-brand-navy md:hidden">
              <span className="flex size-[34px] items-center justify-center rounded-[10px] surface-avatar text-brand-navy-foreground">
                <ShieldCheck className="size-5" strokeWidth={2} aria-hidden="true" />
              </span>
              {APP_NAME}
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
            <div className="ms-auto flex items-center gap-3">
              <NotificationBell className="size-11 bg-card text-brand-navy md:size-[46px] md:border md:border-border" />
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
      </div>
      <BottomNav />
    </>
  );
}
