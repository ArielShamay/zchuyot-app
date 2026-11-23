"use client";

import { createContext, useContext, type ReactNode } from "react";
import { Eye } from "lucide-react";

/** True for the shared demo account: admin screens are view-only (the server rejects every admin change anyway). */
const AdminReadOnlyContext = createContext(false);

export function AdminReadOnlyProvider({ readOnly, children }: { readOnly: boolean; children: ReactNode }) {
  return <AdminReadOnlyContext.Provider value={readOnly}>{children}</AdminReadOnlyContext.Provider>;
}

export function useAdminReadOnly(): boolean {
  return useContext(AdminReadOnlyContext);
}

export function AdminReadOnlyNote({ message }: { message: string }) {
  return (
    <p role="note" data-testid="admin-read-only" className="mb-4 flex items-center gap-2 rounded-lg bg-secondary p-3 text-base text-secondary-foreground">
      <Eye className="size-5 shrink-0" aria-hidden="true" />
      {message}
    </p>
  );
}
