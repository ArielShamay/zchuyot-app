import { TriangleAlert } from "lucide-react";

/** Persistent small warning while logged in through the temporary dev-admin shortcut. */
export function DevAdminBanner() {
  return (
    <div
      role="status"
      className="flex items-center justify-center gap-2 surface-attention-soft px-3 py-1.5 text-sm font-medium text-attention-soft-foreground"
    >
      <TriangleAlert className="size-4 shrink-0" aria-hidden="true" />
      <span>מחובר/ת בכניסת מנהל זמנית (סביבת פיתוח בלבד)</span>
    </div>
  );
}
