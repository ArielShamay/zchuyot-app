"use client";

import { CalendarPlus, Info, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { DateInput, EntityPicker, FormField, MoneyInput, PersonPicker, ProviderPicker } from "@/components/shared";
import { areaLabel, providerKindLabel, relationLabel } from "./labels";
import { MonthPicker, Stepper } from "./inputs";
import { UNIT_LABELS, type ApprovalOpt, type EntitlementOpt, type MemberOpt, type ProviderOpt, type ReceiptDraft } from "./types";

export type DraftErrors = Partial<Record<keyof ReceiptDraft | "split", string>>;

/** Calm, one-sentence validation of the confirmation form. Returns {} when everything needed is there. */
export function validateDraft(d: ReceiptDraft, opts: { split: boolean }): DraftErrors {
  const e: DraftErrors = {};
  if (!d.providerId) e.providerId = "כדאי לבחור ספק, או להוסיף ספק חדש.";
  if (!opts.split && !d.memberId) e.memberId = "כדאי לבחור עבור מי הקבלה.";
  if (!d.entitlementId) e.entitlementId = "כדאי לבחור את סוג הזכות.";
  if (!d.serviceDate) e.serviceDate = "כדאי להזין תאריך, למשל 31.12.2026.";
  if (!d.amountAgorot || d.amountAgorot <= 0) e.amountAgorot = "כדאי להזין את הסכום ששולם.";
  return e;
}

type Props = {
  draft: ReceiptDraft;
  /** `byUser` marks the field as touched so OCR / history suggestions stop overwriting it. */
  onChange: (patch: Partial<ReceiptDraft>) => void;
  onProviderChange?: (id: string | null) => void;
  providers: ProviderOpt[];
  members: MemberOpt[];
  entitlements: EntitlementOpt[];
  approvals: ApprovalOpt[];
  errors: DraftErrors;
  onAddProvider: (typed: string) => void;
  onAddPerson: (typed: string) => void;
  /** Split mode: the beneficiary / units / amount live in the split rows. */
  split?: boolean;
  /** The year the month picker is centred on (server-provided to avoid hydration drift). */
  referenceYear: number;
  /** Date of "today" for the approval validity check. */
  today: string;
  /** When editing, the receipt's own provider approval hint is hidden. */
  hideApprovalHint?: boolean;
};

export function hasActiveApproval(approvals: ApprovalOpt[], d: Pick<ReceiptDraft, "providerId" | "entitlementId" | "memberId" | "serviceDate">, today: string): boolean {
  const date = d.serviceDate || today;
  return approvals.some(
    (a) =>
      a.entitlementId === d.entitlementId &&
      (!a.providerId || a.providerId === d.providerId) &&
      (!a.familyMemberId || !d.memberId || a.familyMemberId === d.memberId) &&
      (!a.issuedAt || a.issuedAt <= date) &&
      (!a.validUntil || a.validUntil >= date),
  );
}

/** The shared receipt fields (provider, beneficiary, type, dates, amount, VAT, number, notes) used by "add" and "edit". */
export function ReceiptFields({
  draft,
  onChange,
  onProviderChange,
  providers,
  members,
  entitlements,
  approvals,
  errors,
  onAddProvider,
  onAddPerson,
  split = false,
  referenceYear,
  today,
  hideApprovalHint,
}: Props) {
  const entitlement = entitlements.find((e) => e.id === draft.entitlementId) ?? null;
  const unit = entitlement?.unit ?? "single";
  const provider = providers.find((p) => p.id === draft.providerId) ?? null;
  const [showNotes, setShowNotes] = useState(Boolean(draft.notes));
  const [showDates, setShowDates] = useState(draft.sessionDates.length > 0);

  const dateLabel = unit === "month" ? "תאריך הקבלה" : unit === "session" ? "תאריך הטיפול" : "תאריך";
  const approvalMissing =
    !hideApprovalHint && provider?.kind === "therapist" && Boolean(draft.entitlementId) && !hasActiveApproval(approvals, draft, today);

  const setSessionDate = (i: number, iso: string) => {
    const next = draft.sessionDates.map((d, idx) => (idx === i ? iso : d));
    onChange({ sessionDates: next });
  };
  const addSessionDate = () => onChange({ sessionDates: [...draft.sessionDates, ""], units: Math.max(draft.units, draft.sessionDates.length + 1) });
  const removeSessionDate = (i: number) => onChange({ sessionDates: draft.sessionDates.filter((_, idx) => idx !== i) });

  return (
    <div className="flex flex-col gap-5">
      <FormField label="ספק" required error={errors.providerId}>
        {(p) => (
          <ProviderPicker
            {...p}
            providers={providers.map((x) => ({ id: x.id, name: x.name, kind: providerKindLabel(x.kind) }))}
            value={draft.providerId}
            onValueChange={(id) => (onProviderChange ? onProviderChange(id) : onChange({ providerId: id }))}
            onAddNew={onAddProvider}
          />
        )}
      </FormField>

      {!split ? (
        <FormField label="עבור מי הקבלה" required error={errors.memberId}>
          {(p) => (
            <PersonPicker
              {...p}
              people={members.map((m) => ({ id: m.id, name: m.name, relation: relationLabel(m.relation) }))}
              value={draft.memberId}
              onValueChange={(id) => onChange({ memberId: id })}
              onAddNew={onAddPerson}
            />
          )}
        </FormField>
      ) : null}

      <FormField label="סוג הזכות" required error={errors.entitlementId} description="אפשר להקליד כדי לחפש.">
        {(p) => (
          <EntityPicker
            {...p}
            placeholder="בחירת סוג זכות"
            emptyText="לא נמצאה זכות בשם הזה"
            options={entitlements.map((e) => ({ id: e.id, label: e.nameHe, description: areaLabel(e.area) }))}
            value={draft.entitlementId}
            onValueChange={(id) => onChange({ entitlementId: id })}
          />
        )}
      </FormField>

      {approvalMissing && provider ? (
        <p role="status" className="flex items-start gap-2 rounded-lg bg-accent px-3 py-2 text-base text-accent-foreground">
          <Info className="mt-1 size-4 shrink-0" aria-hidden="true" />
          <span>
            לא מצאנו אישור פעיל לטיפול הזה אצל {provider.name}. אפשר להמשיך לשמור, ואם יש לך התחייבות מהאגף,{" "}
            <Link href={`/providers/${provider.id}#approvals`} className="font-medium underline underline-offset-4">
              כדאי להוסיף אותה
            </Link>
            .
          </span>
        </p>
      ) : null}

      <FormField label={dateLabel} required error={errors.serviceDate}>
        {(p) => <DateInput {...p} value={draft.serviceDate} onValueChange={(iso) => onChange({ serviceDate: iso })} />}
      </FormField>

      {unit === "month" ? (
        <FormField label="תקופת התשלום" description="לחודש שהקבלה מכסה. אם מדובר בכמה חודשים, בחרו את הראשון." showOptional>
          {(p) => (
            <MonthPicker
              id={p.id}
              aria-describedby={p["aria-describedby"]}
              referenceYear={referenceYear}
              value={draft.periodMonth}
              onValueChange={(m) => onChange({ periodMonth: m, ...(m && !draft.serviceDate ? { serviceDate: `${m}-01` } : {}) })}
            />
          )}
        </FormField>
      ) : null}

      {unit !== "single" && !split ? (
        <FormField label={UNIT_LABELS[unit].question}>
          {(p) => <Stepper {...p} label={UNIT_LABELS[unit].noun} value={draft.units} onValueChange={(n) => onChange({ units: n })} />}
        </FormField>
      ) : null}

      {unit === "session" ? (
        <div className="flex flex-col gap-2">
          {!showDates ? (
            <Button type="button" variant="ghost" className="w-fit" onClick={() => setShowDates(true)}>
              <CalendarPlus aria-hidden="true" />
              הוספת תאריכי המפגשים (לא חובה)
            </Button>
          ) : (
            <FormField label="תאריכי המפגשים" group showOptional description="האגף לפעמים מבקש פירוט תאריכים. אפשר גם להשאיר ריק.">
              <ul className="flex flex-col gap-2">
                {draft.sessionDates.map((d, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <DateInput aria-label={`תאריך מפגש ${i + 1}`} value={d} onValueChange={(iso) => setSessionDate(i, iso)} />
                    </div>
                    <Button type="button" variant="ghost" size="icon" aria-label={`הסרת תאריך מפגש ${i + 1}`} onClick={() => removeSessionDate(i)}>
                      <X aria-hidden="true" />
                    </Button>
                  </li>
                ))}
              </ul>
              <Button type="button" variant="outline" className="w-fit" onClick={addSessionDate}>
                <CalendarPlus aria-hidden="true" />
                הוספת תאריך מפגש
              </Button>
            </FormField>
          )}
        </div>
      ) : null}

      <FormField label={split ? "סכום הקבלה הכולל" : "סכום ששילמת"} required error={errors.amountAgorot}>
        {(p) => <MoneyInput {...p} value={draft.amountAgorot} onValueChange={(n) => onChange({ amountAgorot: n })} />}
      </FormField>

      <div className="flex min-h-14 items-center justify-between gap-3 rounded-xl bg-card px-4 py-2 ring-1 ring-foreground/10">
        <label htmlFor="vat-included" className="flex-1 text-base">
          <span className="font-medium">הסכום כולל מע״מ</span>
          <span className="block text-sm text-muted-foreground">רוב הקבלות כוללות מע״מ. אפשר לבדוק בשורת הסיכום בקבלה.</span>
        </label>
        <Switch id="vat-included" checked={draft.vatIncluded} onCheckedChange={(v) => onChange({ vatIncluded: v })} />
      </div>

      <FormField label="מספר קבלה" showOptional description="עוזר לזהות כפילויות.">
        {(p) => <Input {...p} inputMode="text" autoComplete="off" value={draft.receiptNumber} maxLength={60} onChange={(e) => onChange({ receiptNumber: e.target.value })} />}
      </FormField>

      {showNotes ? (
        <FormField label="הערות" showOptional>
          {(p) => <Textarea {...p} value={draft.notes} maxLength={1000} onChange={(e) => onChange({ notes: e.target.value })} />}
        </FormField>
      ) : (
        <Button type="button" variant="ghost" className="w-fit" onClick={() => setShowNotes(true)}>
          הוספת הערה
        </Button>
      )}
    </div>
  );
}
