import { Hourglass } from "lucide-react";
import Link from "next/link";
import { Money, formatDays, formatReceipts, UnknownAmount } from "@/components/shared";
import { ClaimStatusPicker } from "./status-pickers";
import type { ClaimStatus } from "@/lib/domain-types";
import { UNPAID_DAYS } from "@/lib/engines";
import type { CSSProperties } from "react";
import { dateText, daysSince, periodText } from "./labels";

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

/** Shared cell classes: table cell on desktop, block inside the card on mobile. */
export const CELL = "block px-4 py-3 text-start md:table-cell md:px-3 md:py-0 md:align-middle";
const MOBILE_LABEL = "text-sm text-muted-foreground md:hidden";

/**
 * One claim as a table row (desktop) / card (mobile). Must be rendered inside <tbody>.
 * Exactly one link (the request cell) covers the whole row via a stretched ::after.
 */
export function ClaimListRow({ claim, now = new Date(), color, canWrite = false }: { claim: ClaimRowData; now?: Date; color: string; canWrite?: boolean }) {
  const days = claim.submittedAt && WAITING.includes(claim.status) ? daysSince(claim.submittedAt, now) : null;
  const slow = days !== null && days >= UNPAID_DAYS && claim.receivedAgorot === 0 && ["submitted", "in_review", "approved"].includes(claim.status);
  const period = periodText(claim.periodLabel);
  const provider = claim.providerName ?? "כמה ספקים";
  return (
    <tr
      data-slot="claim-row"
      data-status={claim.status}
      style={{ "--bar": color } as CSSProperties}
      className="relative mb-3 grid grid-cols-2 overflow-hidden rounded-xl border-s-[5px] border-s-[var(--bar)] bg-card ring-1 ring-border transition-colors focus-within:bg-muted/60 hover:bg-muted/60 md:mb-0 md:table-row md:h-14 md:rounded-none md:border-s-0 md:ring-0 md:[&:not(:first-child)]:border-t md:[&:not(:first-child)]:border-border/60"
    >
      <th
        scope="row"
        className="col-span-2 block px-4 pt-3 pb-1 text-start font-normal md:table-cell md:px-3 md:py-0 md:align-middle md:shadow-[inset_-5px_0_0_0_var(--bar)] md:ltr:shadow-[inset_5px_0_0_0_var(--bar)]"
      >
        <Link
          href={`/claims/${claim.id}`}
          className="text-base font-semibold text-foreground outline-none after:absolute after:inset-0 focus-visible:after:outline-3 focus-visible:after:-outline-offset-3 focus-visible:after:outline-ring"
        >
          {provider}
          {period ? <span className="font-normal text-muted-foreground"> · {period}</span> : null}
        </Link>
        <span className="mt-1 flex flex-col gap-0.5 text-sm text-muted-foreground">
          <span>
            ביקשתי: <Money agorot={claim.requestedAgorot} className="font-medium text-foreground" />
            {" · "}
            התקבל: <Money agorot={claim.receivedAgorot} className="font-medium text-foreground" />
          </span>
          {days !== null ? (
            <span
              className={
                slow ? "inline-flex w-fit items-center gap-1.5 rounded-md surface-attention-soft px-2 py-0.5 text-attention-soft-foreground" : undefined
              }
            >
              {slow ? <Hourglass className="size-4" aria-hidden="true" /> : null}
              {days <= 0 ? "הוגשה היום" : `הוגשה לפני ${formatDays(days)}`}
              {slow ? " · עבר זמן, אפשר לברר מול המוקד" : ""}
            </span>
          ) : (
            <span>{formatReceipts(claim.expenseCount)}</span>
          )}
        </span>
      </th>
      <td className={`${CELL} col-span-2 py-1 md:py-0`}>
        <span className={MOBILE_LABEL}>תאריך: </span>
        <span className="tabular-nums">{dateText(claim.submittedAt) || "—"}</span>
      </td>
      <td className={CELL}>
        <span className={`${MOBILE_LABEL} block`}>סכום ששולם</span>
        <Money agorot={claim.requestedAgorot} className="font-medium" />
      </td>
      <td className={CELL}>
        <span className={`${MOBILE_LABEL} block`}>החזר צפוי</span>
        {claim.expectedAgorot === null ? (
          <UnknownAmount reason="עוד לא ידוע" />
        ) : (
          <Money agorot={claim.expectedAgorot} className="font-bold text-brand-navy" />
        )}
      </td>
      <td className="col-span-2 block p-3 md:w-[170px] md:table-cell md:align-middle">
        <ClaimStatusPicker
          claimId={claim.id}
          status={claim.status}
          canWrite={canWrite}
          receiptCount={claim.expenseCount}
          receivedAgorot={claim.receivedAgorot}
          variant="cell"
        />
      </td>
    </tr>
  );
}
