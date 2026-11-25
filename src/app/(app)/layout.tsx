import type { ReactNode } from "react";
import { AppShell } from "@/components/shared/app-shell";
import { requireSession } from "@/server/session";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const session = await requireSession();
  return (
    <AppShell
      userName={session.user.name}
      roleLabel={session.tenant.role === "owner" ? "בעלים" : "עוזר"}
      // The demo account is a platform admin (read-only) but should look like a regular user: no "ניהול" group.
      // /admin itself stays reachable by URL (guards unchanged).
      showAdmin={!session.isDemo && (session.user.role === "admin" || session.user.role === "content_editor")}
      devAdmin={session.isDevAdmin}
    >
      {children}
    </AppShell>
  );
}
