"use client";

import { BellRing, MessageSquareText, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ConfirmDialog, formatDate, notify } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { deleteInquiryAction } from "@/server/actions/inquiries";
import { INQUIRY_CHANNEL_LABEL } from "@/components/features/claims/labels";
import { InquiryFormDialog, type ClaimOption, type InquiryData } from "./inquiry-form";

export type InquiryListItem = InquiryData & { claimLabel?: string | null };

type Props = {
  items: InquiryListItem[];
  today: string;
  /** Inside a claim page: new/edit are fixed to this claim and the claim link is hidden. */
  claimId?: string | null;
  claimOptions?: ClaimOption[];
};

/** Call log. Follow-ups that are due today or earlier get an amber chip (never red). */
export function InquiryList({ items, today, claimId, claimOptions }: Props) {
  const router = useRouter();
  return (
    <ul className="flex flex-col gap-3" data-slot="inquiry-list">
      {items.map((q) => {
        const due = q.followUpOn !== null && q.followUpOn <= today;
        return (
          <li
            key={q.id}
            data-slot="inquiry"
            data-followup-due={due || undefined}
            className="flex flex-col gap-2 rounded-[12px] bg-card p-4 ring-1 ring-border"
          >
            <div className="flex items-start gap-3">
              <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-accent text-primary">
                <MessageSquareText className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-bold text-brand-ink">{q.topic}</h3>
                <p className="text-sm text-muted-foreground">
                  {formatDate(q.occurredOn)} · {INQUIRY_CHANNEL_LABEL[q.channel]}
                  {q.contactName ? ` · ${q.contactName}` : ""}
                </p>
                {q.claimLabel && claimId === undefined && q.claimId ? (
                  <Link href={`/claims/${q.claimId}`} className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline underline-offset-4">
                    {q.claimLabel}
                  </Link>
                ) : null}
              </div>
            </div>
            {q.summary ? <p className="text-base whitespace-pre-line">{q.summary}</p> : null}
            {q.followUpOn ? (
              <p
                className={
                  due
                    ? "inline-flex w-fit items-center gap-1.5 rounded-full bg-attention-soft px-3 py-1 text-sm font-medium text-attention-soft-foreground ring-1 ring-attention/30"
                    : "inline-flex w-fit items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-sm font-medium"
                }
              >
                <BellRing className="size-4" aria-hidden="true" />
                {due ? `הגיע הזמן לחזור ולבדוק (${formatDate(q.followUpOn)})` : `לחזור ולבדוק ב-${formatDate(q.followUpOn)}`}
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <InquiryFormDialog
                inquiry={q}
                claimId={claimId}
                claimOptions={claimOptions}
                today={today}
                trigger={
                  <Button variant="outline" size="sm">
                    <Pencil aria-hidden="true" />
                    עריכה
                  </Button>
                }
              />
              <ConfirmDialog
                title="למחוק את הבירור?"
                description="הבירור יימחק מהיומן. אי אפשר לשחזר אותו."
                confirmLabel="מחיקה"
                destructive
                onConfirm={async () => {
                  const res = await deleteInquiryAction({ id: q.id, claimId: q.claimId });
                  if (res.ok) {
                    notify.success("הבירור נמחק");
                    router.refresh();
                  } else notify.error(res.error);
                }}
                trigger={
                  <Button variant="ghost" size="sm">
                    <Trash2 aria-hidden="true" />
                    מחיקה
                  </Button>
                }
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
