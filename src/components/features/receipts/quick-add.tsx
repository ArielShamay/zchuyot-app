"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/shared";
import { ProviderForm } from "@/components/features/providers/provider-form";
import { createFamilyMemberAction, type FamilyMemberSummary } from "@/server/actions/family";
import { createProviderAction, type ProviderSummary } from "@/server/actions/providers";
import { FormDialog } from "./form-dialog";
import { NativeSelect } from "./inputs";
import { RELATION_OPTIONS } from "./labels";
import type { EntitlementOpt } from "./types";

type ProviderProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialName: string;
  entitlements: EntitlementOpt[];
  onCreated: (p: ProviderSummary) => void;
};

/** "הוספת ספק חדש" without leaving the receipt flow. */
export function QuickAddProviderDialog({ open, onOpenChange, initialName, entitlements, onCreated }: ProviderProps) {
  return (
    <FormDialog open={open} onOpenChange={onOpenChange} title="הוספת ספק חדש" description="כמה פרטים בסיסיים, ואפשר להשלים את השאר אחר כך בעמוד הספק.">
      {/* key: remount with the typed name each time the dialog opens */}
      {open ? (
        <ProviderForm
          key={initialName}
          compact
          initial={{ name: initialName }}
          entitlements={entitlements}
          submitLabel="הוספת הספק"
          onSubmit={createProviderAction}
          onDone={(p) => {
            onCreated(p);
            onOpenChange(false);
          }}
          onCancel={() => onOpenChange(false)}
        />
      ) : null}
    </FormDialog>
  );
}

type PersonProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialName: string;
  onCreated: (m: FamilyMemberSummary) => void;
};

/** "הוספת בן משפחה" without leaving the receipt flow. */
export function QuickAddPersonDialog({ open, onOpenChange, initialName, onCreated }: PersonProps) {
  return (
    <FormDialog open={open} onOpenChange={onOpenChange} title="הוספת בן משפחה" description="אפשר להוסיף תאריך לידה אחר כך בעמוד המשפחה.">
      {open ? <PersonForm key={initialName} initialName={initialName} onCreated={onCreated} onClose={() => onOpenChange(false)} /> : null}
    </FormDialog>
  );
}

function PersonForm({ initialName, onCreated, onClose }: { initialName: string; onCreated: (m: FamilyMemberSummary) => void; onClose: () => void }) {
  const [name, setName] = useState(initialName);
  const [relation, setRelation] = useState<string>("child");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!name.trim()) return setError("כדאי להזין שם.");
    setBusy(true);
    setError(null);
    try {
      const res = await createFamilyMemberAction({ name, relation: relation as FamilyMemberSummary["relation"], birthDate: null, schoolGradeOverride: null });
      if (res.ok) {
        onCreated(res.data);
        onClose();
      } else setError(res.error);
    } catch {
      setError("לא הצלחנו לשמור. אפשר לנסות שוב.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-5" noValidate>
      <FormField label="שם" required>
        {(p) => <Input {...p} autoComplete="off" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />}
      </FormField>
      <FormField label="קרבה">
        {(p) => (
          <NativeSelect {...p} value={relation} onChange={(e) => setRelation(e.target.value)}>
            {RELATION_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </NativeSelect>
        )}
      </FormField>
      {error ? (
        <p role="alert" className="rounded-lg surface-attention-soft px-3 py-2 text-base font-medium text-attention-soft-foreground">
          {error}
        </p>
      ) : null}
      <div className="flex flex-col gap-2 sm:flex-row-reverse">
        <Button type="submit" size="lg" disabled={busy} className="sm:min-w-40">
          {busy ? "שומר…" : "הוספה"}
        </Button>
        <Button type="button" variant="ghost" size="lg" onClick={onClose} disabled={busy}>
          ביטול
        </Button>
      </div>
    </form>
  );
}
