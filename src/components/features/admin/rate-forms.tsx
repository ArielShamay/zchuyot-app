"use client";

import { useAdminReadOnly } from "./read-only";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { notify } from "@/components/shared/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { addRateAction, closeRateAction } from "@/server/actions/admin";
import { UNIT_HE, VAT_HE } from "./labels";
import { NativeSelect } from "./ui";

type SourceChoice = { id: string; url: string; title: string | null };

export function AddRateForm({ code, sources, labels }: { code: string; sources: SourceChoice[]; labels: string[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const readOnly = useAdminReadOnly();
  const [error, setError] = useState<string | null>(null);
  const [f, setF] = useState({ labelHe: "", amount: "", unit: "per_session", vat: "unknown", subcategory: "", validFrom: "", sourceId: "", quote: "" });
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));
  const sel = sources.find((s) => s.id === f.sourceId);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const amountText = f.amount.trim().replace(/,/g, "");
    const amount = amountText === "" ? null : Number(amountText);
    if (amount !== null && !Number.isFinite(amount)) {
      setError("הסכום חייב להיות מספר.");
      return;
    }
    start(async () => {
      const res = await addRateAction(code, {
        labelHe: f.labelHe,
        amount,
        unit: f.unit,
        vat: f.vat,
        subcategory: f.subcategory.trim() === "" ? null : f.subcategory,
        validFrom: f.validFrom,
        sourceId: f.sourceId,
        quote: f.quote,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      notify.saved("גרסת התעריף נוספה. האימות אופס.");
      setF((p) => ({ ...p, amount: "", quote: "" }));
      router.refresh();
    });
  }

  return (
    <details className="rounded-[12px] border p-4">
      <summary className="min-h-12 cursor-pointer text-base font-semibold">הוספת גרסת תעריף</summary>
      <form onSubmit={submit} className="mt-4 flex flex-col gap-4" aria-label="הוספת גרסת תעריף">
        <p className="text-sm text-muted-foreground">
          כל תעריף חייב ציטוט מהמקור הרשמי. השרת בודק שהציטוט מופיע כלשונו בעמוד השמור ושהסכום מופיע בו. תעריף קודם פתוח באותו שם יסגר ביום שלפני תאריך התחילה.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-base">
            שם התעריף
            <Input list="rate-labels" value={f.labelHe} onChange={(e) => set("labelHe", e.target.value)} required />
            <datalist id="rate-labels">
              {labels.map((l) => (
                <option key={l} value={l} />
              ))}
            </datalist>
          </label>
          <label className="flex flex-col gap-1 text-base">
            תת קטגוריה (לא חובה)
            <Input value={f.subcategory} onChange={(e) => set("subcategory", e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-base">
            סכום (בשקלים, או באחוזים כשהיחידה אחוז)
            <Input inputMode="decimal" value={f.amount} onChange={(e) => set("amount", e.target.value)} placeholder="1707.18" />
          </label>
          <label className="flex flex-col gap-1 text-base">
            יחידה
            <NativeSelect value={f.unit} onChange={(e) => set("unit", e.target.value)}>
              {Object.entries(UNIT_HE).map(([k, l]) => (
                <option key={k} value={k}>{l}</option>
              ))}
            </NativeSelect>
          </label>
          <label className="flex flex-col gap-1 text-base">
            מע&quot;מ
            <NativeSelect value={f.vat} onChange={(e) => set("vat", e.target.value)}>
              {Object.entries(VAT_HE).map(([k, l]) => (
                <option key={k} value={k}>{l}</option>
              ))}
            </NativeSelect>
          </label>
          <label className="flex flex-col gap-1 text-base">
            בתוקף מתאריך
            <Input type="date" value={f.validFrom} onChange={(e) => set("validFrom", e.target.value)} required />
          </label>
        </div>
        <label className="flex flex-col gap-1 text-base">
          מקור רשמי
          <NativeSelect value={f.sourceId} onChange={(e) => set("sourceId", e.target.value)} required>
            <option value="">בחירת מקור…</option>
            {sources.map((s) => (
              <option key={s.id} value={s.id}>{s.title || s.url}</option>
            ))}
          </NativeSelect>
          {sel ? (
            <a href={`/admin/sources?source=${sel.id}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-12 items-center text-sm text-primary underline underline-offset-4">
              פתיחת הטקסט השמור של המקור בלשונית חדשה
            </a>
          ) : null}
        </label>
        <label className="flex flex-col gap-1 text-base">
          ציטוט מהמקור (כלשונו)
          <Textarea value={f.quote} onChange={(e) => set("quote", e.target.value)} required />
        </label>
        {error ? (
          <p role="alert" className="rounded-lg surface-attention-soft p-3 text-base font-medium text-attention-soft-foreground">
            {error}
          </p>
        ) : null}
        <div>
          <Button type="submit" disabled={readOnly || pending}>
            {pending ? "בודק ושומר…" : "הוספה"}
          </Button>
        </div>
      </form>
    </details>
  );
}

export function CloseRateButton({ code, rateId, minDate }: { code: string; rateId: string; minDate: string | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const readOnly = useAdminReadOnly();
  const [date, setDate] = useState("");
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const res = await closeRateAction(code, rateId, date);
          if (!res.ok) notify.error(res.error);
          else {
            notify.saved("הגרסה נסגרה. האימות אופס.");
            router.refresh();
          }
        });
      }}
    >
      <label className="sr-only" htmlFor={`close-${rateId}`}>תאריך סיום</label>
      <Input id={`close-${rateId}`} type="date" min={minDate ?? undefined} value={date} onChange={(e) => setDate(e.target.value)} className="h-12 w-44" required />
      <Button type="submit" variant="outline" disabled={readOnly || pending || !date}>
        סגירת גרסה
      </Button>
    </form>
  );
}
