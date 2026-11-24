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
      showAdmin={session.user.role === "admin" || session.user.role === "content_editor"}
      devAdmin={session.isDevAdmin}
    >
      {children}
    </AppShell>
  );
}
