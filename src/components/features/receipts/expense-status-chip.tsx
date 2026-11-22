import { CircleDashed, CircleOff, Hourglass, PackageCheck, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { EXPENSE_STATUS_LABELS, type ExpenseStatusValue } from "./labels";

const META: Record<ExpenseStatusValue, { icon: LucideIcon; className: string }> = {
  pending_submission: { icon: Hourglass, className: "bg-muted text-foreground ring-1 ring-border" },
  in_claim: { icon: PackageCheck, className: "bg-secondary text-secondary-foreground ring-1 ring-primary/20" },
  not_for_submission: { icon: CircleDashed, className: "bg-muted text-foreground ring-1 ring-border" },
  rejected: { icon: CircleOff, className: "bg-attention-soft text-attention-soft-foreground ring-1 ring-attention/30" },
};

/** Receipt status pill: icon + Hebrew text + calm colour (never colour only, never red). */
export function ExpenseStatusChip({ status, className }: { status: ExpenseStatusValue; className?: string }) {
  const meta = META[status];
  const Icon = meta.icon;
  return (
    <span
      data-slot="expense-status-chip"
      data-status={status}
      className={cn("inline-flex min-h-7 w-fit items-center gap-1.5 rounded-full px-3 py-0.5 text-sm font-semibold whitespace-nowrap", meta.className, className)}
    >
      <Icon className="size-4 shrink-0" aria-hidden="true" />
      {EXPENSE_STATUS_LABELS[status]}
    </span>
  );
}
