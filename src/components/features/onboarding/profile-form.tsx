"use client";

import { useId, useState, useTransition, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DateInput, FormField, notify } from "@/components/shared";
import { saveProfileAction, type ProfileFormValues } from "@/server/actions/profile";

export type ProfileInitial = {
  disabilityPercent: number | null;
  special100plus: boolean;
  injuryTypes: string[];
  recognizedAt: string | null;
  recognizedBefore1996: boolean;
  benefitTypes: string[];
  isSingleParent: boolean;
  district: string | null;
};

export const EMPTY_PROFILE: ProfileInitial = {
  disabilityPercent: null,
  special100plus: false,
  injuryTypes: [],
  recognizedAt: null,
  recognizedBefore1996: false,
  benefitTypes: [],
  isSingleParent: false,
  district: null,
};

const INJURIES: { value: string; label: string }[] = [
  { value: "mental", label: "נפשית" },
  { value: "ptsd", label: "פוסט טראומה (PTSD)" },
  { value: "head", label: "ראש" },
  { value: "limbs", label: "גפיים" },
  { value: "back", label: "גב" },
  { value: "vision", label: "ראייה" },
  { value: "hearing", label: "שמיעה" },
  { value: "other", label: "אחר" },
];

const BENEFITS: { value: string; label: string; plain: string }[] = [
  { value: "tagmul", label: "תגמול", plain: "תשלום חודשי קבוע, לפי אחוזי הנכות." },
  { value: "nitzrach", label: "נצרך", plain: "תגמול אובדן כושר עבודה (מוכר גם בשם נצרך)." },
  { value: "tagam", label: "תג\"מ", plain: "תגמול מיוחד. את סוג התגמול אפשר לראות בתלוש." },
];

function CheckRow({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; hint?: ReactNode }) {
  const id = useId();
  return (
    <div className="flex min-h-12 items-start gap-3 rounded-lg py-2">
      <Checkbox id={id} checked={checked} onCheckedChange={(v) => onChange(v === true)} className="mt-1" />
      <Label htmlFor={id} className="flex flex-1 cursor-pointer flex-col items-start gap-0.5 text-base leading-snug font-normal">
        <span className="font-medium">{label}</span>
        {hint ? <span className="text-sm text-muted-foreground">{hint}</span> : null}
      </Label>
    </div>
  );
}

function toggle(list: string[], value: string, on: boolean) {
  return on ? [...new Set([...list, value])] : list.filter((x) => x !== value);
}

type Props = {
  initial: ProfileInitial;
  submitLabel?: string;
  /** Called after a successful save. */
  onSaved?: () => void;
};

/** The eligibility-profile fields. Used by the onboarding wizard (step 1) and /settings/profile. */
export function ProfileForm({ initial, submitLabel = "שמירה", onSaved }: Props) {
  const [v, setV] = useState<ProfileInitial>(initial);
  const [percentText, setPercentText] = useState(initial.disabilityPercent === null ? "" : String(initial.disabilityPercent));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const percentNum = percentText.trim() === "" ? null : Number(percentText);
  const percentInvalid = percentNum !== null && (!Number.isInteger(percentNum) || percentNum < 0 || percentNum > 100);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (percentInvalid) {
      setError("אחוז הנכות צריך להיות מספר שלם בין 0 ל-100.");
      return;
    }
    setError(null);
    const payload: ProfileFormValues = {
      disabilityPercent: percentNum,
      special100plus: v.special100plus,
      injuryTypes: v.injuryTypes as ProfileFormValues["injuryTypes"],
      recognizedAt: v.recognizedAt || null,
      recognizedBefore1996: v.recognizedBefore1996,
      benefitTypes: v.benefitTypes as ProfileFormValues["benefitTypes"],
      isSingleParent: v.isSingleParent,
      district: v.district?.trim() ? v.district.trim() : null,
    };
    startTransition(async () => {
      const res = await saveProfileAction(payload);
      if (res.ok) {
        notify.saved();
        onSaved?.();
      } else {
        setError(res.error);
      }
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-6" noValidate data-testid="profile-form">
      <FormField label="אחוז נכות" description="כמו שמופיע במכתב ההכרה. אפשר להשאיר ריק אם לא זוכרים." error={percentInvalid ? "אפשר להזין מספר שלם בין 0 ל-100." : undefined} showOptional>
        {(p) => (
          <Input
            {...p}
            inputMode="numeric"
            autoComplete="off"
            className="max-w-40"
            value={percentText}
            onChange={(e) => setPercentText(e.target.value.replace(/[^\d]/g, "").slice(0, 3))}
          />
        )}
      </FormField>

      <CheckRow checked={v.special100plus} onChange={(c) => setV({ ...v, special100plus: c })} label="דרגה מיוחדת (מעל 100%)" hint="סמנו רק אם נקבעה לכם דרגה כזו." />

      <FormField label="סוג הפגיעה" description="אפשר לבחור כמה." group showOptional>
        <div className="grid gap-x-4 sm:grid-cols-2">
          {INJURIES.map((i) => (
            <CheckRow key={i.value} checked={v.injuryTypes.includes(i.value)} onChange={(c) => setV({ ...v, injuryTypes: toggle(v.injuryTypes, i.value, c) })} label={i.label} />
          ))}
        </div>
      </FormField>

      <div className="flex flex-col gap-2">
        <FormField label="תאריך ההכרה" showOptional>
          {(p) => <DateInput {...p} value={v.recognizedAt ?? ""} onValueChange={(iso) => setV({ ...v, recognizedAt: iso || null })} max="2100-01-01" />}
        </FormField>
        <CheckRow checked={v.recognizedBefore1996} onChange={(c) => setV({ ...v, recognizedBefore1996: c })} label="הוכרתי לפני 1996" hint="חלק מהזכויות תלויות בזה." />
      </div>

      <FormField label="איזה תשלום חודשי אני מקבל" description="אפשר לבחור כמה. אם לא בטוחים, אפשר לדלג." group showOptional>
        <div className="flex flex-col">
          {BENEFITS.map((b) => (
            <CheckRow key={b.value} checked={v.benefitTypes.includes(b.value)} onChange={(c) => setV({ ...v, benefitTypes: toggle(v.benefitTypes, b.value, c) })} label={b.label} hint={b.plain} />
          ))}
        </div>
      </FormField>

      <CheckRow checked={v.isSingleParent} onChange={(c) => setV({ ...v, isSingleParent: c })} label="הורה יחידני" />

      <FormField label="מחוז" showOptional>
        {(p) => <Input {...p} className="max-w-72" autoComplete="off" value={v.district ?? ""} onChange={(e) => setV({ ...v, district: e.target.value })} />}
      </FormField>

      {error ? (
        <p role="alert" className="rounded-lg surface-attention-soft px-3 py-2 text-base text-attention-soft-foreground">
          {error}
        </p>
      ) : null}

      <Button type="submit" size="lg" disabled={pending} className="w-full sm:w-auto">
        {pending ? "שומר…" : submitLabel}
      </Button>
    </form>
  );
}
