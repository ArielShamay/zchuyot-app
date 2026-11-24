"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { EntityPicker, FormField, MoneyInput } from "@/components/shared";
import { NativeSelect } from "@/components/features/receipts/inputs";
import { areaLabel, PROVIDER_KIND_OPTIONS } from "@/components/features/receipts/labels";
import type { EntitlementOpt } from "@/components/features/receipts/types";
import type { ActionResult } from "@/lib/action-result";
import type { ProviderFormInput, ProviderSummary } from "@/server/actions/providers";

export type ProviderFormValues = {
  name: string;
  kind: string;
  subcategory: string;
  entitlementId: string | null;
  businessNumber: string;
  pricePerUnitAgorot: number | null;
  chargesVat: boolean;
  phone: string;
  email: string;
  address: string;
  notes: string;
};

export const emptyProviderValues: ProviderFormValues = {
  name: "",
  kind: "therapist",
  subcategory: "",
  entitlementId: null,
  businessNumber: "",
  pricePerUnitAgorot: null,
  chargesVat: false,
  phone: "",
  email: "",
  address: "",
  notes: "",
};

type Props = {
  initial?: Partial<ProviderFormValues>;
  entitlements: EntitlementOpt[];
  /** Short version used inside the receipt flow: name, type, default entitlement, VAT. */
  compact?: boolean;
  submitLabel?: string;
  onSubmit: (values: ProviderFormInput) => Promise<ActionResult<ProviderSummary>>;
  onDone: (provider: ProviderSummary) => void;
  onCancel?: () => void;
};

/** Add / edit a provider. The therapist type (subcategory) matters: official rates differ per type. */
export function ProviderForm({ initial, entitlements, compact = false, submitLabel = "שמירה", onSubmit, onDone, onCancel }: Props) {
  const [v, setV] = useState<ProviderFormValues>({ ...emptyProviderValues, ...initial });
  const [error, setError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const listId = useId().replace(/:/g, "");
  const set = (patch: Partial<ProviderFormValues>) => setV((cur) => ({ ...cur, ...patch }));

  const ent = entitlements.find((e) => e.id === v.entitlementId) ?? null;
  const suggestions = ent && ent.subcategories.length > 0 ? ent.subcategories : [...new Set(entitlements.flatMap((e) => e.subcategories))];
  const showSubcategory = v.kind === "therapist" || suggestions.length > 0 || v.subcategory !== "";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!v.name.trim()) {
      setNameError("כדאי לתת לספק שם.");
      return;
    }
    setNameError(undefined);
    setError(null);
    setBusy(true);
    try {
      const res = await onSubmit({
        name: v.name,
        kind: v.kind as ProviderFormInput["kind"],
        subcategory: v.subcategory,
        entitlementId: v.entitlementId,
        businessNumber: v.businessNumber,
        pricePerUnitAgorot: v.pricePerUnitAgorot,
        chargesVat: v.chargesVat,
        phone: v.phone,
        email: v.email,
        address: v.address,
        notes: v.notes,
      });
      if (res.ok) onDone(res.data);
      else setError(res.error);
    } catch {
      setError("לא הצלחנו לשמור. אפשר לנסות שוב.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-5" noValidate>
      <FormField label="שם הספק" required error={nameError}>
        {(p) => <Input {...p} autoComplete="off" value={v.name} maxLength={120} onChange={(e) => set({ name: e.target.value })} />}
      </FormField>

      <FormField label="סוג ספק">
        {(p) => (
          <NativeSelect {...p} value={v.kind} onChange={(e) => set({ kind: e.target.value })}>
            {PROVIDER_KIND_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </NativeSelect>
        )}
      </FormField>

      <FormField label="סוג הזכות הרגיל אצל הספק" showOptional description="נשתמש בו כברירת מחדל כשמוסיפים קבלה. אפשר להקליד כדי לחפש.">
        {(p) => (
          <EntityPicker
            {...p}
            placeholder="בחירת סוג זכות"
            emptyText="לא נמצאה זכות בשם הזה"
            options={entitlements.map((e) => ({ id: e.id, label: e.nameHe, description: areaLabel(e.area) }))}
            value={v.entitlementId}
            onValueChange={(id) => set({ entitlementId: id })}
          />
        )}
      </FormField>

      {showSubcategory ? (
        <FormField
          label={v.kind === "therapist" ? "סוג המטפל/ת" : "סיווג"}
          showOptional
          description={v.kind === "therapist" ? "התעריף הרשמי שונה לפי סוג המטפל, למשל פסיכולוג או עובד סוציאלי." : undefined}
        >
          {(p) => (
            <>
              <Input {...p} list={suggestions.length ? listId : undefined} autoComplete="off" value={v.subcategory} maxLength={80} onChange={(e) => set({ subcategory: e.target.value })} />
              {suggestions.length ? (
                <datalist id={listId}>
                  {suggestions.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              ) : null}
            </>
          )}
        </FormField>
      ) : null}

      <div className="flex min-h-14 items-center justify-between gap-3 rounded-xl bg-card px-4 py-2 ring-1 ring-border">
        <label htmlFor="provider-vat" className="flex-1 text-base">
          <span className="font-medium">הספק גובה מע״מ</span>
          <span className="block text-sm text-muted-foreground">עוסק מורשה שמוציא חשבונית מס.</span>
        </label>
        <Switch id="provider-vat" checked={v.chargesVat} onCheckedChange={(c) => set({ chargesVat: c })} />
      </div>

      {!compact ? (
        <>
          <FormField label="מחיר רגיל ליחידה" showOptional description="למשל מחיר למפגש. משמש להערכה, לא מחליף את הסכום בקבלה.">
            {(p) => <MoneyInput {...p} value={v.pricePerUnitAgorot} onValueChange={(n) => set({ pricePerUnitAgorot: n })} />}
          </FormField>
          <FormField label="מספר עוסק / ח.פ." showOptional>
            {(p) => <Input {...p} inputMode="numeric" autoComplete="off" dir="ltr" className="text-start" value={v.businessNumber} maxLength={20} onChange={(e) => set({ businessNumber: e.target.value })} />}
          </FormField>
          <FormField label="טלפון" showOptional>
            {(p) => <Input {...p} type="tel" autoComplete="off" dir="ltr" className="text-start" value={v.phone} maxLength={40} onChange={(e) => set({ phone: e.target.value })} />}
          </FormField>
          <FormField label="מייל" showOptional>
            {(p) => <Input {...p} type="email" autoComplete="off" dir="ltr" className="text-start" value={v.email} maxLength={120} onChange={(e) => set({ email: e.target.value })} />}
          </FormField>
          <FormField label="כתובת" showOptional>
            {(p) => <Input {...p} autoComplete="off" value={v.address} maxLength={200} onChange={(e) => set({ address: e.target.value })} />}
          </FormField>
          <FormField label="הערות" showOptional>
            {(p) => <Textarea {...p} value={v.notes} maxLength={1000} onChange={(e) => set({ notes: e.target.value })} />}
          </FormField>
        </>
      ) : null}

      {error ? (
        <p role="alert" className="rounded-lg surface-attention-soft px-3 py-2 text-base font-medium text-attention-soft-foreground">
          {error}
        </p>
      ) : null}

      <div className="flex flex-col gap-2 sm:flex-row-reverse">
        <Button type="submit" size="lg" disabled={busy} className="sm:min-w-40">
          {busy ? "שומר…" : submitLabel}
        </Button>
        {onCancel ? (
          <Button type="button" variant="ghost" size="lg" onClick={onCancel} disabled={busy}>
            ביטול
          </Button>
        ) : null}
      </div>
    </form>
  );
}
