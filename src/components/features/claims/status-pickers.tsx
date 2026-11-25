"use client";

import { ClaimStatusBadge, StatusPicker, claimStatusMeta, type StatusOption } from "@/components/shared";
import { ExpenseStatusChip } from "@/components/features/receipts/expense-status-chip";
import { EXPENSE_STATUS_LABELS } from "@/components/features/receipts/labels";
import { BadgeCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { notify } from "@/components/shared";
import { Button } from "@/components/ui/button";
import type { ClaimStatus } from "@/lib/domain-types";
import { setClaimStatusAction, setReceiptStatusAction } from "@/server/actions/claims";

/** Every claim status the user may pick by hand ("draft" is internal). */
const CLAIM_PICKABLE: ClaimStatus[] = [
  "ready",
  "submitted",
  "in_review",
  "needs_completion",
  "approved",
  "partially_paid",
  "paid",
  "rejected",
  "appealed",
  "closed",
];

const ASK: Partial<Record<ClaimStatus, StatusOption<ClaimStatus>["ask"]>> = {
  partially_paid: "amount",
  needs_completion: "note",
  rejected: "note",
};

const claimOption = (s: ClaimStatus): StatusOption<ClaimStatus> => ({ value: s, label: claimStatusMeta[s].label, ask: ASK[s] });
export const CLAIM_STATUS_OPTIONS: StatusOption<ClaimStatus>[] = CLAIM_PICKABLE.map(claimOption);

type ClaimPickerProps = {
  claimId: string;
  status: ClaimStatus;
  canWrite: boolean;
  /** Number of receipts in the claim (shown as a hint when more than one). */
  receiptCount?: number;
  receivedAgorot?: number;
  variant?: "soft" | "cell";
  badgeClassName?: string;
};

/** Claim status pill that opens the status list. */
export function ClaimStatusPicker({ claimId, status, canWrite, receiptCount, receivedAgorot, variant = "soft", badgeClassName }: ClaimPickerProps) {
  const options = status === "draft" ? [claimOption("draft"), ...CLAIM_STATUS_OPTIONS] : CLAIM_STATUS_OPTIONS;
  return (
    <StatusPicker
      value={status}
      options={options}
      canWrite={canWrite}
      block={variant === "cell"}
      hint={receiptCount && receiptCount > 1 ? `השינוי חל על כל הבקשה (${receiptCount} קבלות).` : undefined}
      defaultAmountAgorot={receivedAgorot && receivedAgorot > 0 ? receivedAgorot : undefined}
      onSelectAction={(to, extra) => setClaimStatusAction({ claimId, to, note: extra.note, receivedAgorot: extra.amountAgorot })}
    >
      <ClaimStatusBadge status={status} variant={variant} className={badgeClassName} />
    </StatusPicker>
  );
}

type ReceiptTarget = ClaimStatus | "pending_submission" | "not_for_submission";

const RECEIPT_OPTIONS: StatusOption<ReceiptTarget>[] = [
  { value: "pending_submission", label: EXPENSE_STATUS_LABELS.pending_submission },
  { value: "not_for_submission", label: EXPENSE_STATUS_LABELS.not_for_submission },
  ...CLAIM_STATUS_OPTIONS.filter((o) => o.value !== "ready"),
];

type ReceiptPickerProps = {
  expenseId: string;
  /** Status of the receipt itself. */
  expenseStatus: keyof typeof EXPENSE_STATUS_LABELS;
  /** Status of the claim the receipt is in (null when it is not in a claim yet). */
  claimStatus: ClaimStatus | null;
  claimReceiptCount?: number;
  receivedAgorot?: number;
  canWrite: boolean;
};

/**
 * The combined status of one receipt: the claim's status when it is in a claim, otherwise "ממתינה להגשה" / "לא להגשה".
 * Picking a claim status for a free receipt creates a claim for it.
 */
export function ReceiptStatusPicker({ expenseId, expenseStatus, claimStatus, claimReceiptCount, receivedAgorot, canWrite }: ReceiptPickerProps) {
  const value: ReceiptTarget = claimStatus ?? (expenseStatus === "not_for_submission" ? "not_for_submission" : "pending_submission");
  return (
    <StatusPicker
      value={value}
      options={RECEIPT_OPTIONS}
      canWrite={canWrite}
      hint={claimStatus && claimReceiptCount && claimReceiptCount > 1 ? `הקבלה בבקשה עם עוד קבלות. שינוי לסטטוס של בקשה חל על כולן (${claimReceiptCount}).` : undefined}
      defaultAmountAgorot={receivedAgorot && receivedAgorot > 0 ? receivedAgorot : undefined}
      onSelectAction={(to, extra) => setReceiptStatusAction({ expenseId, to, note: extra.note, receivedAgorot: extra.amountAgorot })}
    >
      {claimStatus ? <ClaimStatusBadge status={claimStatus} /> : <ExpenseStatusChip status={value === "not_for_submission" ? "not_for_submission" : "pending_submission"} />}
    </StatusPicker>
  );
}

/** Statuses in which the money is still on its way, so "the money arrived" makes sense. */
export const AWAITING_MONEY: ClaimStatus[] = ["submitted", "in_review", "needs_completion", "approved", "partially_paid", "appealed"];

/** One click: "the money arrived" (marks the claim paid; the amount is recorded automatically). */
export function MoneyReceivedButton({ claimId, expenseId, size = "lg" }: { claimId?: string; expenseId?: string; size?: "default" | "lg" }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      size={size}
      data-testid="money-received"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = claimId
            ? await setClaimStatusAction({ claimId, to: "paid" })
            : await setReceiptStatusAction({ expenseId: expenseId!, to: "paid" });
          if (res.ok) {
            notify.saved("מעולה, סימנו שהכסף התקבל ✓");
            router.refresh();
          } else notify.error(res.error);
        })
      }
    >
      <BadgeCheck aria-hidden="true" />
      {pending ? "מעדכן…" : "הכסף התקבל ✓"}
    </Button>
  );
}
