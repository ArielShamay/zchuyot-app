"use client";

import { Banknote, Copy } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ConfirmDialog, DateInput, FormField, MoneyInput, notify } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { addClaimPaymentAction, resubmitClaimAction } from "@/server/actions/claims";
import { NativeSelect } from "./native-select";

const SOURCES: Record<string, string> = { payslip: "תלוש", bank_transfer: "העברה בנקאית", direct_provider: "תשלום ישיר לספק", wallet: "ארנק שנתי" };

/** "הוספת תשלום": records money received for this claim and assigns all of it to the claim in one step. */
export function AddClaimPayment({ claimId, today }: { claimId: string; today: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [date, setDate] = useState(today);
  const [month, setMonth] = useState("");
  const [amount, setAmount] = useState<number | null>(null);
  const [source, setSource] = useState("payslip");
  const [error, setError] = useState<string | null>(null);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!date || !amount || amount <= 0) return setError("כדאי להזין תאריך וסכום גדול מאפס.");
    setError(null);
    startTransition(async () => {
      const res = await addClaimPaymentAction({ claimId, receivedOn: date, payslipMonth: month || null, amountAgorot: amount, source });
      if (res.ok) {
        notify.saved("התשלום נוסף לבקשה ✓");
        setOpen(false);
        router.refresh();
      } else setError(res.error);
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (v) {
          setDate(today);
          setMonth("");
          setAmount(null);
          setSource("payslip");
          setError(null);
        }
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" data-testid="add-claim-payment">
          <Banknote aria-hidden="true" />
          הוספת תשלום
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-lg">תשלום שהתקבל על הבקשה</DialogTitle>
          <DialogDescription className="text-base">נרשום את התשלום ונשייך אותו לבקשה הזו, בבת אחת.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <FormField label="תאריך קבלה" required>
            {(p) => <DateInput {...p} value={date} onValueChange={setDate} />}
          </FormField>
          <FormField label="סכום" required>
            {(p) => <MoneyInput {...p} value={amount} onValueChange={setAmount} />}
          </FormField>
          <FormField label="חודש התלוש" showOptional>
            {(p) => <Input {...p} type="month" value={month} onChange={(e) => setMonth(e.target.value)} />}
          </FormField>
          <FormField label="מקור">
            {(p) => (
              <NativeSelect {...p} value={source} onChange={(e) => setSource(e.target.value)}>
                {Object.entries(SOURCES).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </NativeSelect>
            )}
          </FormField>
          {error ? (
            <p role="alert" className="rounded-lg surface-attention-soft px-3 py-2 text-base text-attention-soft-foreground">
              {error}
            </p>
          ) : null}
          <DialogFooter className="gap-2 sm:flex-row-reverse sm:justify-start">
            <Button type="submit" size="lg" disabled={pending}>
              {pending ? "שומר…" : "שמירה ושיוך לבקשה"}
            </Button>
            <Button type="button" variant="ghost" size="lg" disabled={pending} onClick={() => setOpen(false)}>
              ביטול
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** "הגשה מחדש": a new draft with the same receipts (they leave the old claim). */
export function ResubmitClaimButton({ claimId }: { claimId: string }) {
  const router = useRouter();
  return (
    <ConfirmDialog
      title="להגיש את הבקשה מחדש?"
      description="ניצור בקשה חדשה בטיוטה עם אותן קבלות. הקבלות יעברו אליה מהבקשה הנוכחית, וההיסטוריה של הבקשה הנוכחית נשמרת."
      confirmLabel="יצירת בקשה חדשה"
      onConfirm={async () => {
        const res = await resubmitClaimAction({ claimId });
        if (res.ok) {
          notify.success("נוצרה בקשה חדשה בטיוטה");
          router.push(`/claims/${res.data.id}`);
        } else notify.error(res.error);
      }}
      trigger={
        <Button variant="outline" data-testid="resubmit-claim">
          <Copy aria-hidden="true" />
          הגשה מחדש
        </Button>
      }
    />
  );
}
