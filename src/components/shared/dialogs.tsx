"use client";

import { BellRing } from "lucide-react";
import { addDays, addMonths } from "date-fns";
import { useState, type ReactNode } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type ConfirmDialogProps = {
  title: string;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** ONLY for deletions: the confirm button turns red. Everything else stays calm. */
  destructive?: boolean;
  onConfirm: () => unknown;
  /** Element that opens the dialog (uncontrolled). */
  trigger?: ReactNode;
  /** Controlled mode. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

/**
 * Confirmation dialog. Focus starts on "ביטול" (safe default). Destructive actions should say what happens
 * and that it can be undone ("עובר לסל ל-30 יום") in `description`.
 */
export function ConfirmDialog({
  title,
  description,
  confirmLabel = "אישור",
  cancelLabel = "ביטול",
  destructive = false,
  onConfirm,
  trigger,
  open,
  onOpenChange,
}: ConfirmDialogProps) {
  const [busy, setBusy] = useState(false);
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      {trigger ? <AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger> : null}
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {description ? <AlertDialogDescription>{description}</AlertDialogDescription> : null}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>{cancelLabel}</AlertDialogCancel>
          <AlertDialogAction
            variant={destructive ? "destructive" : "default"}
            disabled={busy}
            onClick={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                await onConfirm();
                onOpenChange?.(false);
              } finally {
                setBusy(false);
              }
            }}
          >
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export type SnoozeOption = { id: string; label: string; until: (now: Date) => Date };

export const defaultSnoozeOptions: SnoozeOption[] = [
  { id: "tomorrow", label: "מחר", until: (n) => addDays(n, 1) },
  { id: "3days", label: "בעוד 3 ימים", until: (n) => addDays(n, 3) },
  { id: "week", label: "בעוד שבוע", until: (n) => addDays(n, 7) },
  { id: "month", label: "בעוד חודש", until: (n) => addMonths(n, 1) },
];

type SnoozeProps = {
  onSnooze: (until: Date, optionId: string) => void;
  options?: SnoozeOption[];
  label?: string;
  menuTitle?: string;
  /** Reference time (tests). */
  now?: Date;
  /** Custom trigger; defaults to a ghost button. */
  trigger?: ReactNode;
};

/** "תזכיר לי" menu: postpone without guilt. Calls onSnooze(date, optionId). */
export function Snooze({
  onSnooze,
  options = defaultSnoozeOptions,
  label = "תזכיר לי",
  menuTitle = "להזכיר לך מתי?",
  now,
  trigger,
}: SnoozeProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {trigger ?? (
          <Button variant="ghost">
            <BellRing aria-hidden="true" />
            {label}
          </Button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-48">
        <DropdownMenuLabel>{menuTitle}</DropdownMenuLabel>
        {options.map((o) => (
          <DropdownMenuItem key={o.id} onSelect={() => onSnooze(o.until(now ?? new Date()), o.id)}>
            {o.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
