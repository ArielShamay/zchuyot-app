"use client";

import { EyeOff, Pencil, Plus, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, notify } from "@/components/shared";
import { FormDialog } from "@/components/features/receipts/form-dialog";
import type { EntitlementOpt } from "@/components/features/receipts/types";
import { createProviderAction, setProviderActiveAction, updateProviderAction } from "@/server/actions/providers";
import { ProviderForm, type ProviderFormValues } from "./provider-form";

export function AddProviderButton({ entitlements }: { entitlements: EntitlementOpt[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" size="lg" onClick={() => setOpen(true)}>
        <Plus aria-hidden="true" />
        הוספת ספק
      </Button>
      <FormDialog open={open} onOpenChange={setOpen} title="הוספת ספק" description="אפשר להשלים פרטים נוספים בכל שלב.">
        {open ? (
          <ProviderForm
            entitlements={entitlements}
            submitLabel="הוספת הספק"
            onSubmit={createProviderAction}
            onCancel={() => setOpen(false)}
            onDone={(p) => {
              setOpen(false);
              notify.saved(`הספק "${p.name}" נוסף ✓`);
              router.push(`/providers/${p.id}`);
              router.refresh();
            }}
          />
        ) : null}
      </FormDialog>
    </>
  );
}

export function EditProviderButton({ id, values, entitlements }: { id: string; values: Partial<ProviderFormValues>; entitlements: EntitlementOpt[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="outline" size="lg" onClick={() => setOpen(true)}>
        <Pencil aria-hidden="true" />
        עריכת פרטים
      </Button>
      <FormDialog open={open} onOpenChange={setOpen} title="עריכת פרטי הספק" description="אחרי השמירה נחשב מחדש את הצפי של הקבלות.">
        {open ? (
          <ProviderForm
            initial={values}
            entitlements={entitlements}
            onSubmit={(v) => updateProviderAction({ id, values: v })}
            onCancel={() => setOpen(false)}
            onDone={() => {
              setOpen(false);
              notify.saved("הפרטים נשמרו ✓");
              router.refresh();
            }}
          />
        ) : null}
      </FormDialog>
    </>
  );
}

/** Hide / show a provider. Hiding keeps every receipt and claim, the provider just leaves the pickers. */
export function ToggleActiveButton({ id, isActive, name }: { id: string; isActive: boolean; name: string }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);

  async function apply(next: boolean) {
    const res = await setProviderActiveAction({ id, isActive: next });
    if (res.ok) {
      notify.saved(next ? "הספק חזר לרשימה ✓" : "הספק הוסתר ✓");
      router.refresh();
    } else notify.error(res.error);
  }

  return isActive ? (
    <>
      <Button type="button" variant="ghost" size="lg" onClick={() => setConfirm(true)}>
        <EyeOff aria-hidden="true" />
        הסתרת הספק
      </Button>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={`להסתיר את ${name}?`}
        description="הספק לא יופיע ברשימות הבחירה. כל הקבלות והבקשות נשארות, ואפשר להחזיר אותו בכל זמן."
        confirmLabel="הסתרה"
        onConfirm={() => apply(false)}
      />
    </>
  ) : (
    <Button type="button" variant="outline" size="lg" onClick={() => void apply(true)}>
      <RotateCcw aria-hidden="true" />
      החזרת הספק לרשימה
    </Button>
  );
}
