import type { ReactNode } from "react";
import { AdminReadOnlyNote, AdminReadOnlyProvider } from "@/components/features/admin/read-only";
import { DEMO_ADMIN_READ_ONLY } from "@/server/demo";
import { requireAdmin } from "@/server/session";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const s = await requireAdmin();
  return (
    <AdminReadOnlyProvider readOnly={s.isDemo}>
      {s.isDemo ? <AdminReadOnlyNote message={DEMO_ADMIN_READ_ONLY} /> : null}
      {children}
    </AdminReadOnlyProvider>
  );
}
