"use client";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  description: string;
  openLabel?: string;
  continueLabel: string;
  onOpen: () => void;
  onContinue: () => void;
};

/**
 * Calm duplicate warning: "נראה שהקבלה הזו כבר קיימת". Primary choice opens the existing receipt; the other one
 * continues anyway. Esc / outside click just closes (nothing is saved).
 */
export function DuplicateDialog({
  open,
  onOpenChange,
  title = "נראה שהקבלה הזו כבר קיימת",
  description,
  openLabel = "פתיחת הקבלה הקיימת",
  continueLabel,
  onOpen,
  onContinue,
}: Props) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={onContinue}>{continueLabel}</AlertDialogCancel>
          <AlertDialogAction onClick={onOpen}>{openLabel}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
