import { ChevronLeft, Hourglass } from "lucide-react";
import Link from "next/link";
import { ClaimStatusBadge, Money, formatDays, formatReceipts, UnknownAmount } from "@/components/shared";
import type { ClaimStatus } from "@/lib/domain-types";
import { UNPAID_DAYS } from "@/lib/engines";
import { daysSince, periodText } from "./labels";

export type ClaimRowData = {
  id: string;
  providerName: string | null;
  periodLabel: string | null;
  status: ClaimStatus;
  requestedAgorot: number;
  expectedAgorot: number | null;
  receivedAgorot: number;
  expenseCount: number;
  submittedAt: Date | null;
};

const WAITING: ClaimStatus[] = ["submitted", "in_review", "approved", "appealed", "needs_completion", "partially_paid"];

/** One claim in the list: provider, period, status, the three amounts and a calm "days since submission" line. */
export function ClaimListRow({ claim, now = new Date() }: { claim: ClaimRowData; now?: Date }) {
  const days = claim.submittedAt && WAITING.includes(claim.status) ? daysSince(claim.submittedAt, now) : null;
  const slow = days !== null && days >= UNPAID_DAYS && claim.receivedAgorot === 0 && ["submitted", "in_review", "approved"].includes(claim.status);
  const period = periodText(claim.periodLabel);
  return (
    <li data-slot="claim-row" data-status={claim.status}>
      <Link
        href={`/claims/${claim.id}`}
        className="flex min-h-14 items-center gap-3 px-4 py-3 outline-none transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
      >
        <span className="flex min-w-0 flex-1 flex-col gap-1.5 text-start">
          <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <span className="text-base font-semibold">
              {claim.providerName ?? "כמה ספקים"}
              {period ? <span className="font-normal text-muted-foreground"> · {period}</span> : null}
            </span>
            <ClaimStatusBadge status={claim.status} />
          </span>
          <span className="flex flex-wrap gap-x-4 gap-y-0.5 text-sm text-muted-foreground">
            <span>
              ביקשתי: <Money agorot={claim.requestedAgorot} className="font-medium text-foreground" />
            </span>
            <span>
              צפוי:{" "}
              {claim.expectedAgorot === null ? (
                <UnknownAmount reason="עוד לא ידוע" />
              ) : (
                <Money agorot={claim.expectedAgorot} className="font-medium text-foreground" />
              )}
            </span>
            <span>
              התקבל: <Money agorot={claim.receivedAgorot} className="font-medium text-foreground" />
            </span>
          </span>
          {days !== null ? (
            <span
              className={
                slow
                  ? "inline-flex w-fit items-center gap-1.5 rounded-md bg-attention-soft px-2 py-0.5 text-sm text-attention"
                  : "text-sm text-muted-foreground"
              }
            >
              {slow ? <Hourglass className="size-4" aria-hidden="true" /> : null}
              {days <= 0 ? "הוגשה היום" : `הוגשה לפני ${formatDays(days)}`}
              {slow ? " · עבר זמן, אפשר לברר מול המוקד" : ""}
            </span>
          ) : (
            <span className="text-sm text-muted-foreground">{formatReceipts(claim.expenseCount)}</span>
          )}
        </span>
        <ChevronLeft className="size-5 shrink-0 text-muted-foreground ltr:rotate-180" aria-hidden="true" />
      </Link>
    </li>
  );
}
