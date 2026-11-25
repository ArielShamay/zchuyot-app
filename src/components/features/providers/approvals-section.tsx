"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { CapMeter, ConfirmDialog, DateInput, DeadlineChip, EntityPicker, FormField, StatusPicker, formatDate, notify } from "@/components/shared";
import { DocumentUploadButton } from "@/components/features/documents/document-upload";
import { FormDialog } from "@/components/features/receipts/form-dialog";
import { NativeSelect } from "@/components/features/receipts/inputs";
import { areaLabel } from "@/components/features/receipts/labels";
import type { EntitlementOpt, MemberOpt } from "@/components/features/receipts/types";
import { createApprovalAction, deleteApprovalAction, setApprovalStatusAction, updateApprovalAction, type ApprovalFormInput } from "@/server/actions/providers";

export type ApprovalView = {
  id: string;
  entitlementId: string;
  entitlementName: string;
  familyMemberId: string | null;
  memberName: string | null;
  approvalNumber: string | null;
  issuedAt: string | null;
  validUntil: string | null;
  quotaUnits: number | null;
  status: "active" | "expired" | "renewed" | "cancelled";
  notes: string | null;
  usedUnits: number;
};

const STATUS_LABEL = { active: "פעילה", expired: "פג תוקף", renewed: "חודשה", cancelled: "בוטלה" } as const;

type Props = {
  providerId: string;
  approvals: ApprovalView[];
  entitlements: EntitlementOpt[];
  members: MemberOpt[];
  defaultEntitlementId: string | null;
  canWrite: boolean;
  /** Today (ISO), server-provided. */
  today: string;
};

/** התחייבויות: list, add, edit, delete, with validity and quota usage. */
export function ApprovalsSection({ providerId, approvals, entitlements, members, defaultEntitlementId, canWrite, today }: Props) {
  const router = useRouter();
  const [editing, setEditing] = useState<ApprovalView | "new" | null>(null);
  const [deleting, setDeleting] = useState<ApprovalView | null>(null);

  return (
    <div className="flex flex-col gap-3">
      {approvals.length === 0 ? (
        <p className="rounded-xl bg-card p-4 text-base text-muted-foreground ring-1 ring-border">
          עוד לא הוספת התחייבות לספק הזה. אם האגף אישר מספר טיפולים, כדאי להוסיף אותה כדי לעקוב אחרי המכסה.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {approvals.map((a) => (
            <li key={a.id} className="flex flex-col gap-3 rounded-xl bg-card p-4 ring-1 ring-border">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-base font-semibold">{a.entitlementName}</p>
                  <p className="text-sm text-muted-foreground">
                    {a.approvalNumber ? `מספר ${a.approvalNumber}` : "ללא מספר"}
                    {a.memberName ? ` · ${a.memberName}` : " · כל המשפחה"}
                  </p>
                  <div className="mt-1">
                    <StatusPicker
                      value={a.status}
                      canWrite={canWrite}
                      options={(Object.keys(STATUS_LABEL) as (keyof typeof STATUS_LABEL)[]).map((v) => ({ value: v, label: STATUS_LABEL[v] }))}
                      onSelectAction={(status) => setApprovalStatusAction({ id: a.id, status })}
                    >
                      <span className="inline-flex min-h-7 items-center rounded-full bg-muted px-3 text-sm font-semibold ring-1 ring-border">{STATUS_LABEL[a.status]}</span>
                    </StatusPicker>
                  </div>
                </div>
                {a.validUntil && a.status === "active" ? <DeadlineChip date={a.validUntil} now={today} prefix="בתוקף" /> : null}
              </div>
              <p className="text-sm text-muted-foreground">
                {a.issuedAt ? `מ-${formatDate(a.issuedAt)}` : ""} {a.validUntil ? `עד ${formatDate(a.validUntil)}` : "ללא תאריך סיום"}
              </p>
              {a.quotaUnits ? (
                <CapMeter label="ניצול המכסה" used={a.usedUnits} cap={a.quotaUnits} format={(n) => `${n}`} formatText={(n) => `${n} טיפולים`} />
              ) : (
                <p className="text-sm text-muted-foreground">נוצלו {a.usedUnits} טיפולים · לא הוגדרה מכסה.</p>
              )}
              {a.notes ? <p className="text-base">{a.notes}</p> : null}
              {canWrite ? (
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => setEditing(a)}>
                    <Pencil aria-hidden="true" />
                    עריכה
                  </Button>
                  <DocumentUploadButton label="צירוף מסמך" defaultKind="approval" entity={{ type: "approval", id: a.id }} variant="outline" size="sm" />
                  <Button type="button" variant="ghost" size="sm" onClick={() => setDeleting(a)}>
                    <Trash2 aria-hidden="true" />
                    מחיקה
                  </Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {canWrite ? (
        <Button type="button" variant="outline" size="lg" className="w-fit" onClick={() => setEditing("new")}>
          <Plus aria-hidden="true" />
          הוספת התחייבות
        </Button>
      ) : null}

      <FormDialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)} title={editing === "new" ? "הוספת התחייבות" : "עריכת התחייבות"} description="אפשר למלא רק את מה שכתוב באישור שקיבלת.">
        {editing ? (
          <ApprovalForm
            key={editing === "new" ? "new" : editing.id}
            providerId={providerId}
            initial={editing === "new" ? null : editing}
            entitlements={entitlements}
            members={members}
            defaultEntitlementId={defaultEntitlementId}
            onClose={() => setEditing(null)}
            onSaved={() => {
              setEditing(null);
              notify.saved("ההתחייבות נשמרה ✓");
              router.refresh();
            }}
          />
        ) : null}
      </FormDialog>

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        destructive
        title="למחוק את ההתחייבות?"
        description="הקבלות נשארות, אבל נפסיק לעקוב אחרי המכסה הזו ונחשב מחדש את הצפי. אי אפשר לבטל את הפעולה."
        confirmLabel="מחיקה"
        onConfirm={async () => {
          if (!deleting) return;
          const res = await deleteApprovalAction({ id: deleting.id });
          if (res.ok) {
            notify.success("ההתחייבות נמחקה");
            router.refresh();
          } else notify.error(res.error);
        }}
      />
    </div>
  );
}

function ApprovalForm({
  providerId,
  initial,
  entitlements,
  members,
  defaultEntitlementId,
  onClose,
  onSaved,
}: {
  providerId: string;
  initial: ApprovalView | null;
  entitlements: EntitlementOpt[];
  members: MemberOpt[];
  defaultEntitlementId: string | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [entitlementId, setEntitlementId] = useState<string | null>(initial?.entitlementId ?? defaultEntitlementId);
  const [memberId, setMemberId] = useState(initial?.familyMemberId ?? "");
  const [number, setNumber] = useState(initial?.approvalNumber ?? "");
  const [issuedAt, setIssuedAt] = useState(initial?.issuedAt ?? "");
  const [validUntil, setValidUntil] = useState(initial?.validUntil ?? "");
  const [quota, setQuota] = useState(initial?.quotaUnits ? String(initial.quotaUnits) : "");
  const [status, setStatus] = useState<ApprovalView["status"]>(initial?.status ?? "active");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [errors, setErrors] = useState<{ entitlement?: string; quota?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const er: typeof errors = {};
    if (!entitlementId) er.entitlement = "כדאי לבחור את סוג הזכות של ההתחייבות.";
    const quotaNum = quota.trim() === "" ? null : Number(quota);
    if (quotaNum !== null && (!Number.isInteger(quotaNum) || quotaNum < 1)) er.quota = "המכסה צריכה להיות מספר שלם, למשל 20.";
    setErrors(er);
    if (Object.keys(er).length) return;
    const values: ApprovalFormInput = {
      providerId,
      entitlementId: entitlementId as string,
      familyMemberId: memberId || null,
      approvalNumber: number,
      issuedAt: issuedAt || null,
      validUntil: validUntil || null,
      quotaUnits: quotaNum,
      status,
      notes,
    };
    setBusy(true);
    setError(null);
    try {
      const res = initial ? await updateApprovalAction({ id: initial.id, values }) : await createApprovalAction(values);
      if (res.ok) onSaved();
      else setError(res.error);
    } catch {
      setError("לא הצלחנו לשמור. אפשר לנסות שוב.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <FormField label="סוג הזכות" required error={errors.entitlement}>
        {(p) => (
          <EntityPicker
            {...p}
            placeholder="בחירת סוג זכות"
            options={entitlements.map((x) => ({ id: x.id, label: x.nameHe, description: areaLabel(x.area) }))}
            value={entitlementId}
            onValueChange={setEntitlementId}
          />
        )}
      </FormField>
      <FormField label="עבור מי" showOptional>
        {(p) => (
          <NativeSelect {...p} value={memberId} onChange={(e) => setMemberId(e.target.value)}>
            <option value="">כל המשפחה</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </NativeSelect>
        )}
      </FormField>
      <FormField label="מספר התחייבות" showOptional>
        {(p) => <Input {...p} autoComplete="off" value={number} maxLength={60} onChange={(e) => setNumber(e.target.value)} />}
      </FormField>
      <FormField label="בתוקף מתאריך" showOptional>
        {(p) => <DateInput {...p} value={issuedAt} onValueChange={setIssuedAt} />}
      </FormField>
      <FormField label="בתוקף עד" showOptional>
        {(p) => <DateInput {...p} value={validUntil} onValueChange={setValidUntil} />}
      </FormField>
      <FormField label="מכסת טיפולים" showOptional error={errors.quota} description="כמה טיפולים אושרו בסך הכול.">
        {(p) => <Input {...p} inputMode="numeric" autoComplete="off" value={quota} onChange={(e) => setQuota(e.target.value.replace(/\D/g, ""))} />}
      </FormField>
      {initial ? (
        <FormField label="מצב">
          {(p) => (
            <NativeSelect {...p} value={status} onChange={(e) => setStatus(e.target.value as ApprovalView["status"])}>
              {Object.entries(STATUS_LABEL).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </NativeSelect>
          )}
        </FormField>
      ) : null}
      <FormField label="הערות" showOptional>
        {(p) => <Textarea {...p} value={notes} maxLength={500} onChange={(e) => setNotes(e.target.value)} />}
      </FormField>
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
  );
}
