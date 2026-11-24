"use client";

import { Pencil, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, notify } from "@/components/shared";
import { deleteReceiptAction, updateReceiptAction } from "@/server/actions/receipts";
import { FormDialog } from "./form-dialog";
import { QuickAddPersonDialog, QuickAddProviderDialog } from "./quick-add";
import { ReceiptFields, validateDraft, type DraftErrors } from "./receipt-fields";
import type { MemberOpt, ProviderOpt, ReceiptDraft, ReceiptFormData } from "./types";

type Props = {
  expenseId: string;
  initial: ReceiptDraft;
  data: ReceiptFormData;
  today: string;
  canWrite: boolean;
  /** Receipts that are part of a claim cannot be deleted before they leave it. */
  inClaim: boolean;
};

/** Edit and delete controls of the receipt details screen. */
export function ReceiptActions({ expenseId, initial, data, today, canWrite, inClaim }: Props) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  if (!canWrite) return null;
  return (
    <div className="flex flex-col gap-2 sm:flex-row">
      <Button type="button" size="lg" onClick={() => setEditing(true)}>
        <Pencil aria-hidden="true" />
        עריכת הקבלה
      </Button>
      <Button type="button" size="lg" variant="outline" onClick={() => setDeleting(true)}>
        <Trash2 aria-hidden="true" />
        מחיקת הקבלה
      </Button>

      <FormDialog open={editing} onOpenChange={setEditing} title="עריכת הקבלה" description="אחרי השמירה נחשב מחדש כמה צפוי לחזור.">
        {editing ? (
          <EditForm
            expenseId={expenseId}
            initial={initial}
            data={data}
            today={today}
            onClose={() => setEditing(false)}
            onSaved={() => {
              setEditing(false);
              notify.saved("הקבלה עודכנה ✓");
              router.refresh();
            }}
          />
        ) : null}
      </FormDialog>

      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        destructive
        title="למחוק את הקבלה?"
        description={
          inClaim
            ? "הקבלה הזו חלק מבקשה. כדי למחוק אותה צריך קודם להוציא אותה מהבקשה."
            : "הקבלה והקובץ שלה יימחקו, ונחשב מחדש את הצפי של שאר הקבלות. אי אפשר לבטל את הפעולה."
        }
        confirmLabel="מחיקה"
        onConfirm={async () => {
          const res = await deleteReceiptAction({ id: expenseId });
          if (res.ok) {
            notify.success("הקבלה נמחקה");
            router.push("/receipts");
            router.refresh();
          } else {
            notify.error(res.error);
          }
        }}
      />
    </div>
  );
}

function EditForm({
  expenseId,
  initial,
  data,
  today,
  onClose,
  onSaved,
}: {
  expenseId: string;
  initial: ReceiptDraft;
  data: ReceiptFormData;
  today: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState<ReceiptDraft>(initial);
  const [providers, setProviders] = useState<ProviderOpt[]>(data.providers);
  const [members, setMembers] = useState<MemberOpt[]>(data.members);
  const [errors, setErrors] = useState<DraftErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [addProvider, setAddProvider] = useState({ open: false, typed: "" });
  const [addPerson, setAddPerson] = useState({ open: false, typed: "" });

  const unit = data.entitlements.find((e) => e.id === draft.entitlementId)?.unit ?? "single";
  const change = (patch: Partial<ReceiptDraft>) => {
    setDraft((d) => ({ ...d, ...patch, ...(patch.sessionDates ? { units: Math.max(patch.units ?? d.units, patch.sessionDates.filter(Boolean).length) } : {}) }));
    setErrors((e) => {
      const copy = { ...e };
      for (const k of Object.keys(patch) as (keyof ReceiptDraft)[]) delete copy[k];
      return copy;
    });
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const v = validateDraft(draft, { split: false });
    if (Object.keys(v).length > 0) {
      setErrors(v);
      setError("חסר עוד פרט קטן כדי לשמור. סימנו לך מה.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await updateReceiptAction({
        id: expenseId,
        providerId: draft.providerId as string,
        familyMemberId: draft.memberId as string,
        entitlementId: draft.entitlementId as string,
        serviceDate: draft.serviceDate,
        periodMonth: unit === "month" && draft.periodMonth ? draft.periodMonth : null,
        units: unit === "single" ? 1 : draft.units,
        sessionDates: unit === "session" ? draft.sessionDates.filter(Boolean) : [],
        amountPaidAgorot: draft.amountAgorot as number,
        vatIncluded: draft.vatIncluded,
        receiptNumber: draft.receiptNumber,
        notes: draft.notes,
      });
      if (res.ok) onSaved();
      else setError(res.error);
    } catch {
      setError("לא הצלחנו לשמור. אפשר לנסות שוב.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
    <form onSubmit={submit} className="flex flex-col gap-5" noValidate>
      <ReceiptFields
        draft={draft}
        onChange={change}
        providers={providers}
        members={members}
        entitlements={data.entitlements}
        approvals={data.approvals}
        errors={errors}
        referenceYear={Number(today.slice(0, 4))}
        today={today}
        hideApprovalHint
        onAddProvider={(typed) => setAddProvider({ open: true, typed })}
        onAddPerson={(typed) => setAddPerson({ open: true, typed })}
      />
      {error ? (
        <p role="alert" className="rounded-lg surface-attention-soft px-3 py-2 text-base font-medium text-attention-soft-foreground">
          {error}
        </p>
      ) : null}
      <div className="flex flex-col gap-2 sm:flex-row-reverse">
        <Button type="submit" size="lg" disabled={busy} className="sm:min-w-40">
          {busy ? "שומר…" : "שמירה"}
        </Button>
        <Button type="button" variant="ghost" size="lg" onClick={onClose} disabled={busy}>
          ביטול
        </Button>
      </div>
    </form>
    {/* Outside the <form>: React bubbles submit events of portalled dialogs through the component tree. */}
      <QuickAddProviderDialog
        open={addProvider.open}
        onOpenChange={(open) => setAddProvider((s) => ({ ...s, open }))}
        initialName={addProvider.typed}
        entitlements={data.entitlements}
        onCreated={(p) => {
          setProviders((l) => [...l, { id: p.id, name: p.name, kind: p.kind, subcategory: p.subcategory, entitlementId: p.entitlementId, businessNumber: null, chargesVat: p.chargesVat }]);
          change({ providerId: p.id });
        }}
      />
      <QuickAddPersonDialog
        open={addPerson.open}
        onOpenChange={(open) => setAddPerson((s) => ({ ...s, open }))}
        initialName={addPerson.typed}
        onCreated={(m) => {
          setMembers((l) => [...l, { id: m.id, name: m.name, relation: m.relation }]);
          change({ memberId: m.id });
        }}
      />
    </>
  );
}
