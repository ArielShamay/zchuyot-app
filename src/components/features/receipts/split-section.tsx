"use client";

import { Divide } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { FormField, Money, MoneyInput } from "@/components/shared";
import { Stepper } from "./inputs";
import { relationLabel } from "./labels";
import type { MemberOpt } from "./types";

export type SplitRow = { memberId: string; amountAgorot: number | null; units: number };

/** Splits `total` (agorot) between n people; the leftover agorot go to the first ones so the parts always add up. */
export function splitEvenly(total: number, n: number): number[] {
  if (n <= 0) return [];
  const base = Math.floor(total / n);
  const rest = total - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < rest ? 1 : 0));
}

export function splitSum(rows: SplitRow[]): number {
  return rows.reduce((s, r) => s + (r.amountAgorot ?? 0), 0);
}

type Props = {
  members: MemberOpt[];
  rows: SplitRow[];
  onRowsChange: (rows: SplitRow[]) => void;
  total: number | null;
  /** Show a per-person count (sessions / months). */
  unitNoun: string | null;
  error?: string;
};

/** "הקבלה על כמה בני משפחה": pick the people, then split the amount (evenly in one tap, or by hand). */
export function SplitSection({ members, rows, onRowsChange, total, unitNoun, error }: Props) {
  const selected = new Set(rows.map((r) => r.memberId));
  const sum = splitSum(rows);

  const evenly = (list: SplitRow[]) => {
    if (total === null || list.length === 0) return list;
    const parts = splitEvenly(total, list.length);
    return list.map((r, i) => ({ ...r, amountAgorot: parts[i] }));
  };

  const toggle = (id: string, on: boolean) => {
    const next = on ? [...rows, { memberId: id, amountAgorot: null, units: 1 }] : rows.filter((r) => r.memberId !== id);
    onRowsChange(evenly(next));
  };
  const update = (id: string, patch: Partial<SplitRow>) => onRowsChange(rows.map((r) => (r.memberId === id ? { ...r, ...patch } : r)));
  const nameOf = (id: string) => members.find((m) => m.id === id)?.name ?? "";

  return (
    <div className="flex flex-col gap-4">
      <FormField label="על מי הקבלה" group required error={error} description="סמנו את כל מי שהקבלה מכסה. נחלק את הסכום בלחיצה.">
        <ul className="flex flex-col gap-2">
          {members.map((m) => (
            <li key={m.id}>
              <label className="flex min-h-14 cursor-pointer items-center gap-3 rounded-xl bg-card px-4 py-2 ring-1 ring-foreground/10 has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-ring">
                <Checkbox checked={selected.has(m.id)} onCheckedChange={(c) => toggle(m.id, c === true)} className="size-6" />
                <span className="flex flex-col">
                  <span className="text-base font-medium">{m.name}</span>
                  {relationLabel(m.relation) ? <span className="text-sm text-muted-foreground">{relationLabel(m.relation)}</span> : null}
                </span>
              </label>
            </li>
          ))}
        </ul>
      </FormField>

      {rows.length > 0 ? (
        <div className="flex flex-col gap-3 rounded-xl bg-muted/50 p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-base font-medium">חלוקת הסכום</p>
            <Button type="button" variant="outline" size="sm" disabled={total === null} onClick={() => onRowsChange(evenly(rows))}>
              <Divide aria-hidden="true" />
              חלוקה שווה
            </Button>
          </div>
          <ul className="flex flex-col gap-3">
            {rows.map((r) => (
              <li key={r.memberId} className="flex flex-col gap-2 rounded-lg bg-card p-3 ring-1 ring-foreground/10">
                <p className="text-base font-medium">{nameOf(r.memberId)}</p>
                <FormField label="סכום">
                  {(p) => <MoneyInput {...p} value={r.amountAgorot} onValueChange={(n) => update(r.memberId, { amountAgorot: n })} />}
                </FormField>
                {unitNoun ? (
                  <FormField label={`כמות (${unitNoun})`}>
                    {(p) => <Stepper {...p} label={unitNoun} value={r.units} onValueChange={(n) => update(r.memberId, { units: n })} />}
                  </FormField>
                ) : null}
              </li>
            ))}
          </ul>
          <p role="status" className={total !== null && sum === total ? "text-sm text-success" : "text-sm font-medium text-attention"}>
            {total === null ? (
              "כדאי להזין קודם את סכום הקבלה הכולל."
            ) : sum === total ? (
              <>
                הסכום מתחלק בדיוק: <Money agorot={sum} />
              </>
            ) : (
              <>
                חולק <Money agorot={sum} /> מתוך <Money agorot={total} />. כדי לשמור, הסכומים צריכים להסתכם בסכום הקבלה.
              </>
            )}
          </p>
        </div>
      ) : null}
    </div>
  );
}
