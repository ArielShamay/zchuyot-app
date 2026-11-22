import type { ReactNode } from "react";
import { BottomNav } from "./bottom-nav";
import { Sidebar } from "./sidebar";
import { DevAdminBanner } from "./dev-admin-banner";
import { NotificationBell } from "@/components/features/notifications/notification-bell";

type Props = {
  children: ReactNode;
  userName: string;
  showAdmin: boolean;
  devAdmin: boolean;
};

export function AppShell({ children, userName, showAdmin, devAdmin }: Props) {
  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:start-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-3 focus:text-primary-foreground"
      >
        דילוג לתוכן
      </a>
      <Sidebar showAdmin={showAdmin} userName={userName} />
      <div className="md:ps-64">
        {devAdmin ? <DevAdminBanner /> : null}
        <header className="mx-auto flex w-full max-w-4xl items-center justify-end px-4 pt-2 md:px-8">
          <NotificationBell />
        </header>
        <main
          id="main"
          tabIndex={-1}
          className="mx-auto w-full max-w-4xl px-4 pt-2 pb-28 outline-none md:px-8 md:pb-12"
        >
          {children}
        </main>
      </div>
      <BottomNav />
    </>
  );
}
