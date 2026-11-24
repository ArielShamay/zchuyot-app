"use client";

import { Pencil, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { DateInput, FormField, notify } from "@/components/shared";
import { FormDialog } from "@/components/features/receipts/form-dialog";
import { NativeSelect } from "@/components/features/receipts/inputs";
import { RELATION_OPTIONS } from "@/components/features/receipts/labels";
import { createFamilyMemberAction, setFamilyMemberActiveAction, updateFamilyMemberAction, type FamilyMemberFormInput } from "@/server/actions/family";

const GRADE_OPTIONS: { value: string; label: string }[] = [
  { value: "", label: "לפי תאריך הלידה (אוטומטי)" },
  { value: "-2", label: "גן טרום טרום חובה" },
  { value: "-1", label: "גן טרום חובה" },
  { value: "0", label: "גן חובה" },
  ...["א", "ב", "ג", "ד", "ה", "ו", "ז", "ח", "ט", "י", "יא", "יב"].map((l, i) => ({ value: String(i + 1), label: `כיתה ${l}'` })),
];

export type MemberValues = { name: string; relation: string; birthDate: string; schoolGradeOverride: number | null };

function MemberForm({ initial, onSubmit, onClose, submitLabel }: { initial: MemberValues; onSubmit: (v: FamilyMemberFormInput) => Promise<{ ok: boolean; error?: string }>; onClose: () => void; submitLabel: string }) {
  const [v, setV] = useState(initial);
  const [nameError, setNameError] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!v.name.trim()) return setNameError("כדאי להזין שם.");
    setNameError(undefined);
    setBusy(true);
    setError(null);
    try {
      const res = await onSubmit({
        name: v.name,
        relation: v.relation as FamilyMemberFormInput["relation"],
        birthDate: v.birthDate || null,
        schoolGradeOverride: v.schoolGradeOverride,
      });
      if (!res.ok) setError(res.error ?? "לא הצלחנו לשמור. אפשר לנסות שוב.");
    } catch {
      setError("לא הצלחנו לשמור. אפשר לנסות שוב.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <FormField label="שם" required error={nameError}>
        {(p) => <Input {...p} autoComplete="off" value={v.name} maxLength={80} onChange={(e) => setV({ ...v, name: e.target.value })} />}
      </FormField>
      <FormField label="קרבה">
        {(p) => (
          <NativeSelect {...p} value={v.relation} onChange={(e) => setV({ ...v, relation: e.target.value })}>
            {RELATION_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </NativeSelect>
        )}
      </FormField>
      <FormField label="תאריך לידה" showOptional description="לפיו נחשב את הגיל והכיתה, ונראה אילו זכויות רלוונטיות.">
        {(p) => <DateInput {...p} value={v.birthDate} onValueChange={(iso) => setV({ ...v, birthDate: iso })} />}
      </FormField>
      {v.relation === "child" ? (
        <FormField label="כיתה" showOptional description="רק אם הכיתה שונה ממה שמחושב, למשל אחרי דילוג או הישארות שנה.">
          {(p) => (
            <NativeSelect {...p} value={v.schoolGradeOverride === null ? "" : String(v.schoolGradeOverride)} onChange={(e) => setV({ ...v, schoolGradeOverride: e.target.value === "" ? null : Number(e.target.value) })}>
              {GRADE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </NativeSelect>
          )}
        </FormField>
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
        <Button type="button" variant="ghost" size="lg" onClick={onClose} disabled={busy}>
          ביטול
        </Button>
      </div>
    </form>
  );
}

export function AddMemberButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" size="lg" onClick={() => setOpen(true)}>
        <Plus aria-hidden="true" />
        הוספת בן משפחה
      </Button>
      <FormDialog open={open} onOpenChange={setOpen} title="הוספת בן משפחה">
        {open ? (
          <MemberForm
            initial={{ name: "", relation: "child", birthDate: "", schoolGradeOverride: null }}
            submitLabel="הוספה"
            onClose={() => setOpen(false)}
            onSubmit={async (v) => {
              const res = await createFamilyMemberAction(v);
              if (res.ok) {
                setOpen(false);
                notify.saved("נוסף ✓");
                router.refresh();
                return { ok: true };
              }
              return { ok: false, error: res.error };
            }}
          />
        ) : null}
      </FormDialog>
    </>
  );
}

export function EditMemberButton({ id, name, values }: { id: string; name: string; values: MemberValues }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)} aria-label={`עריכה: ${name}`}>
        <Pencil aria-hidden="true" />
        עריכה
      </Button>
      <FormDialog open={open} onOpenChange={setOpen} title={`עריכת ${name}`}>
        {open ? (
          <MemberForm
            initial={values}
            submitLabel="שמירה"
            onClose={() => setOpen(false)}
            onSubmit={async (v) => {
              const res = await updateFamilyMemberAction({ id, values: v });
              if (res.ok) {
                setOpen(false);
                notify.saved("נשמר ✓");
                router.refresh();
                return { ok: true };
              }
              return { ok: false, error: res.error };
            }}
          />
        ) : null}
      </FormDialog>
    </>
  );
}

/** Active toggle: inactive members leave the receipt pickers but all their data stays. */
export function ActiveSwitch({ id, name, isActive }: { id: string; name: string; isActive: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const htmlId = `active-${id}`;
  return (
    <div className="flex items-center gap-3">
      <Switch
        id={htmlId}
        checked={isActive}
        disabled={busy}
        aria-label={`${name}: פעיל/ה`}
        onCheckedChange={async (next) => {
          setBusy(true);
          try {
            const res = await setFamilyMemberActiveAction({ id, isActive: next });
            if (res.ok) {
              notify.saved(next ? "חזר/ה לרשימה ✓" : "הוסתר/ה מהרשימות ✓");
              router.refresh();
            } else notify.error(res.error);
          } finally {
            setBusy(false);
          }
        }}
      />
      <label htmlFor={htmlId} className="text-base">
        {isActive ? "פעיל/ה" : "מוסתר/ת"}
      </label>
    </div>
  );
}
