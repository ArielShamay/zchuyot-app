"use client";

import { Pencil, Plus, Trash2, Undo2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ConfirmDialog, FormField, Money, UnknownAmount, formatDate, notify } from "@/components/shared";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  addExpenseToClaimAction,
  deleteClaimAction,
  removeExpenseFromClaimAction,
  updateClaimDetailsAction,
} from "@/server/actions/claims";
import { CLAIM_CHANNELS, CLAIM_CHANNEL_LABEL, type ClaimChannel } from "./labels";
import { NativeSelect } from "./native-select";

/** Edit submission channel and the Ministry's reference number. */
export function ClaimDetailsEditor({
  claimId,
  channel,
  reference,
}: {
  claimId: string;
  channel: ClaimChannel | null;
  reference: string | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [ch, setCh] = useState<ClaimChannel | "">(channel ?? "");
  const [ref, setRef] = useState(reference ?? "");
  const [error, setError] = useState<string | null>(null);

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (v) {
          setCh(channel ?? "");
          setRef(reference ?? "");
          setError(null);
        }
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Pencil aria-hidden="true" />
          עריכת ערוץ ומספר פנייה
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-lg">ערוץ הגשה ומספר פנייה</DialogTitle>
          <DialogDescription className="text-base">מספר הפנייה עוזר מאוד בשיחה עם המוקד.</DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            startTransition(async () => {
              const res = await updateClaimDetailsAction({ claimId, channel: ch || null, modReferenceNumber: ref });
              if (res.ok) {
                notify.saved();
                setOpen(false);
                router.refresh();
              } else setError(res.error);
            });
          }}
        >
          <FormField label="איפה הגשת" showOptional>
            {(p) => (
              <NativeSelect {...p} value={ch} onChange={(e) => setCh(e.target.value as ClaimChannel | "")}>
                <option value="">לא צוין</option>
                {CLAIM_CHANNELS.map((c) => (
                  <option key={c} value={c}>
                    {CLAIM_CHANNEL_LABEL[c]}
                  </option>
                ))}
              </NativeSelect>
            )}
          </FormField>
          <FormField label="מספר פנייה מהאגף" showOptional>
            {(p) => <Input {...p} value={ref} onChange={(e) => setRef(e.target.value)} maxLength={60} dir="ltr" className="text-start" />}
          </FormField>
          {error ? (
            <p role="alert" className="rounded-lg surface-attention-soft px-3 py-2 text-base text-attention-soft-foreground">
              {error}
            </p>
          ) : null}
          <DialogFooter className="gap-2 sm:flex-row-reverse sm:justify-start">
            <Button type="submit" size="lg" disabled={pending}>
              {pending ? "שומר…" : "שמירה"}
            </Button>
            <Button type="button" variant="ghost" size="lg" onClick={() => setOpen(false)}>
              ביטול
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Delete a draft / ready claim (receipts go back to the monthly basket). */
export function DeleteClaimButton({ claimId }: { claimId: string }) {
  const router = useRouter();
  return (
    <ConfirmDialog
      title="למחוק את הבקשה?"
      description="הבקשה תימחק, והקבלות שלה יחזרו ל״מחכה להגשה״. אי אפשר לשחזר את הבקשה עצמה."
      confirmLabel="מחיקת הבקשה"
      destructive
      onConfirm={async () => {
        const res = await deleteClaimAction({ claimId });
        if (res.ok) {
          notify.success("הבקשה נמחקה. הקבלות חזרו לסל");
          router.push("/claims");
          router.refresh();
        } else notify.error(res.error);
      }}
      trigger={
        <Button variant="ghost">
          <Trash2 aria-hidden="true" />
          מחיקת הבקשה
        </Button>
      }
    />
  );
}

export type ClaimExpenseRow = {
  id: string;
  serial: number;
  memberName: string | null;
  serviceDate: string;
  receiptNumber: string | null;
  amountAgorot: number;
  expectedAgorot: number | null;
};

/** Receipts in the claim. While the claim is a draft / ready, receipts can be taken out or added from the pending ones. */
export function ClaimExpenses({
  claimId,
  expenses,
  addable,
  editable,
}: {
  claimId: string;
  expenses: ClaimExpenseRow[];
  addable: ClaimExpenseRow[];
  editable: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const run = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>, msg: string) =>
    startTransition(async () => {
      const res = await fn();
      if (res.ok) {
        notify.success(msg);
        router.refresh();
      } else notify.error(res.error);
    });

  return (
    <div className="flex flex-col gap-4">
      {expenses.length === 0 ? (
        <p className="text-base text-muted-foreground">עוד אין קבלות בבקשה.</p>
      ) : (
        <ul className="divide-y overflow-hidden rounded-[12px] bg-card ring-1 ring-border" data-slot="claim-expenses">
          {expenses.map((e) => (
            <li key={e.id} className="flex min-h-14 items-center gap-3 px-4 py-2.5">
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-base font-medium">
                  <Link href={`/receipts/${e.id}`} className="text-primary underline-offset-4 hover:underline">
                    <span className="tabular-nums">#{e.serial}</span> {formatDate(e.serviceDate)}
                  </Link>
                  {e.memberName ? <span className="font-normal"> · {e.memberName}</span> : null}
                  {e.receiptNumber ? <span className="font-normal text-muted-foreground"> · קבלה {e.receiptNumber}</span> : null}
                </span>
                <span className="text-sm text-muted-foreground">
                  צפוי: {e.expectedAgorot === null ? <UnknownAmount reason="עוד לא ידוע" /> : <Money agorot={e.expectedAgorot} />}
                </span>
              </span>
              <Money agorot={e.amountAgorot} className="text-base font-bold text-brand-navy" />
              {editable ? (
                <ConfirmDialog
                  title="להוציא את הקבלה מהבקשה?"
                  description="הקבלה לא נמחקת. היא תחזור ל״מחכה להגשה״."
                  confirmLabel="הוצאה מהבקשה"
                  onConfirm={async () => {
                    const res = await removeExpenseFromClaimAction({ claimId, expenseId: e.id });
                    if (res.ok) {
                      notify.success("הקבלה חזרה ל״מחכה להגשה״");
                      router.refresh();
                    } else notify.error(res.error);
                  }}
                  trigger={
                    <Button variant="ghost" size="icon-sm" aria-label={`הוצאה מהבקשה: קבלה מתאריך ${formatDate(e.serviceDate)}`}>
                      <Undo2 aria-hidden="true" />
                    </Button>
                  }
                />
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {editable && addable.length > 0 ? (
        <div className="flex flex-col gap-2">
          <h3 className="text-base font-bold text-brand-ink">קבלות של אותו ספק שאפשר להוסיף</h3>
          <ul className="divide-y overflow-hidden rounded-[12px] ring-1 ring-border">
            {addable.map((e) => (
              <li key={e.id} className="flex items-center gap-3 px-4 py-2.5">
                <span className="min-w-0 flex-1 text-base">
                  {formatDate(e.serviceDate)}
                  {e.receiptNumber ? <span className="text-muted-foreground"> · קבלה {e.receiptNumber}</span> : null}
                </span>
                <Money agorot={e.amountAgorot} className="text-base font-bold text-brand-navy" />
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pending}
                  onClick={() => run(() => addExpenseToClaimAction({ claimId, expenseId: e.id }), "הקבלה נוספה לבקשה ✓")}
                >
                  <Plus aria-hidden="true" />
                  הוספה
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
