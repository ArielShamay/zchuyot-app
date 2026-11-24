"use client";

import { CircleCheck, CircleDashed, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ConfirmDialog, DateInput, EmptyState, FormField, formatDate, formatMonth, Money, MoneyInput, notify } from "@/components/shared";
import { allocatePaymentAction, createPaymentAction, deletePaymentAction } from "@/server/actions/money";
import { AllocationEditor } from "./allocation-editor";
import type { ClaimOption, GrantOption, PaymentView } from "./data";

const SOURCE_LABELS: Record<string, string> = { payslip: "תלוש", bank_transfer: "העברה בנקאית", direct_provider: "תשלום ישיר לספק", wallet: "ארנק שנתי" };

type Props = { payments: PaymentView[]; claims: ClaimOption[]; grants: GrantOption[]; year: number; canWrite: boolean };

export function PaymentsPanel({ payments, claims, grants, year, canWrite }: Props) {
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-4">
      {canWrite ? (
        adding ? (
          <AddPaymentForm year={year} onDone={() => setAdding(false)} />
        ) : (
          <Button variant="outline" size="lg" className="self-start" onClick={() => setAdding(true)}>
            <Plus aria-hidden="true" />
            הוספת תשלום ידנית
          </Button>
        )
      ) : null}

      {payments.length === 0 ? (
        <EmptyState title={`אין עדיין תשלומים ב-${year}`} description="תשלומים נכנסים מהתאמת תלוש, או אפשר להוסיף ידנית." />
      ) : (
        <ul className="divide-y overflow-hidden rounded-[12px] bg-card ring-1 ring-border" data-testid="payments-list">
          {payments.map((p) => (
            <PaymentRow key={p.id} p={p} claims={claims} grants={grants} open={openId === p.id} onToggle={() => setOpenId(openId === p.id ? null : p.id)} canWrite={canWrite} />
          ))}
        </ul>
      )}
    </div>
  );
}

function PaymentRow({ p, claims, grants, open, onToggle, canWrite }: { p: PaymentView; claims: ClaimOption[]; grants: GrantOption[]; open: boolean; onToggle: () => void; canWrite: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const full = p.unallocatedAgorot <= 0;
  const none = p.allocatedAgorot === 0;
  const panelId = `alloc-${p.id}`;

  function remove() {
    startTransition(async () => {
      const res = await deletePaymentAction(p.id);
      if (res.ok) {
        notify.saved("התשלום הוסר ✓");
        router.refresh();
      } else notify.error(res.error);
    });
  }

  return (
    <li className="flex min-h-16 flex-col gap-3 px-4 py-3.5" data-testid="payment-row">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-1">
        <div className="min-w-0 flex-1">
          <p className="text-base font-medium">
            <Money agorot={p.amountAgorot} className="font-bold text-brand-navy" /> · {SOURCE_LABELS[p.source] ?? p.source}
          </p>
          <p className="text-sm text-muted-foreground">
            התקבל {formatDate(p.receivedOn)}
            {p.payslipMonth ? ` · תלוש ${formatMonth(p.payslipMonth)}` : ""}
            {p.description ? ` · ${p.description}` : ""}
          </p>
        </div>
        {full ? (
          <span className="inline-flex min-h-7 items-center gap-1.5 rounded-full surface-success-soft px-3 text-sm font-medium text-success">
            <CircleCheck className="size-4" aria-hidden="true" />
            שויך במלואו
          </span>
        ) : (
          <span className="inline-flex min-h-7 items-center gap-1.5 rounded-full surface-attention-soft px-3 text-sm font-medium text-attention-soft-foreground">
            <CircleDashed className="size-4" aria-hidden="true" />
            {none ? "טרם שויך" : "שויך חלקית"}
            <span className="sr-only">, נותר </span>
            <Money agorot={p.unallocatedAgorot} />
          </span>
        )}
      </div>
      {canWrite ? (
        <div className="flex flex-wrap gap-2">
          <Button variant={full ? "ghost" : "outline"} onClick={onToggle} aria-expanded={open} aria-controls={panelId}>
            {open ? "סגירה" : full ? "עריכת השיוך" : "שיוך לבקשה או למענק"}
          </Button>
          <ConfirmDialog
            title="להסיר את התשלום?"
            description="התשלום והשיוכים שלו יוסרו, וסטטוס הבקשות יחושב מחדש."
            confirmLabel="הסרה"
            destructive
            onConfirm={remove}
            trigger={
              <Button variant="ghost" disabled={pending}>
                הסרה
              </Button>
            }
          />
        </div>
      ) : null}
      {open ? (
        <div id={panelId}>
          <AllocationEditor
            totalAgorot={p.amountAgorot}
            claims={claims}
            grants={grants}
            initial={p.allocations}
            onSubmit={async (allocations) => {
              const res = await allocatePaymentAction({ paymentId: p.id, allocations });
              if (!res.ok) return res.error;
              notify.saved("השיוך נשמר ✓");
              onToggle();
              router.refresh();
              return null;
            }}
          />
        </div>
      ) : null}
    </li>
  );
}

function AddPaymentForm({ year, onDone }: { year: number; onDone: () => void }) {
  const router = useRouter();
  const [date, setDate] = useState("");
  const [month, setMonth] = useState("");
  const [amount, setAmount] = useState<number | null>(null);
  const [source, setSource] = useState("payslip");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!date || !amount || amount <= 0) {
      setError("כדאי להזין תאריך וסכום גדול מאפס.");
      return;
    }
    setError(null);
    startTransition(async () => {
      const res = await createPaymentAction({ receivedOn: date, payslipMonth: month || null, amountAgorot: amount, source, description: note || null });
      if (res.ok) {
        notify.saved("התשלום נוסף ✓ אפשר לשייך אותו עכשיו");
        router.refresh();
        onDone();
      } else setError(res.error);
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 rounded-[12px] bg-card p-4 ring-1 ring-border" noValidate data-testid="add-payment-form">
      <h3 className="text-lg font-bold text-brand-ink">תשלום חדש</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="תאריך קבלה" required>
          {(p) => <DateInput {...p} value={date} onValueChange={setDate} max={`${year + 1}-12-31`} />}
        </FormField>
        <FormField label="סכום" required>
          {(p) => <MoneyInput {...p} value={amount} onValueChange={setAmount} />}
        </FormField>
        <FormField label="חודש התלוש" showOptional>
          {(p) => <Input {...p} type="month" value={month} onChange={(e) => setMonth(e.target.value)} />}
        </FormField>
        <FormField label="מקור">
          {(p) => (
            <select
              {...p}
              value={source}
              onChange={(e) => setSource(e.target.value)}
              className="h-12 w-full rounded-xl border border-input bg-field px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {Object.entries(SOURCE_LABELS).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          )}
        </FormField>
      </div>
      <FormField label="הערה" showOptional>
        {(p) => <Input {...p} value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />}
      </FormField>
      {error ? (
        <p role="alert" className="rounded-lg surface-attention-soft px-3 py-2 text-base text-attention-soft-foreground">
          {error}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? "שומר…" : "שמירת התשלום"}
        </Button>
        <Button type="button" variant="ghost" size="lg" onClick={onDone}>
          ביטול
        </Button>
      </div>
    </form>
  );
}
