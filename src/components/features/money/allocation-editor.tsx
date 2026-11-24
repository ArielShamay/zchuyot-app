"use client";

import { Plus, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { FormField, formatMoney, Money, MoneyInput } from "@/components/shared";
import type { AllocationFormInput } from "@/server/actions/money-allocations";
import type { AllocationRowInit, ClaimOption, GrantOption } from "./data";

type Row = { key: number; target: string; amount: number | null };

const toTarget = (r: AllocationRowInit) => `${r.kind}:${r.id}`;

type Props = {
  totalAgorot: number;
  claims: ClaimOption[];
  grants: GrantOption[];
  initial?: AllocationRowInit[];
  /** Returns an error text to show, or null on success. */
  onSubmit: (allocations: AllocationFormInput[]) => Promise<string | null>;
  submitLabel?: string;
  pending?: boolean;
  /** Optional extra button next to the submit (e.g. "לא קשור להחזר"). */
  extra?: React.ReactNode;
};

/**
 * Splits one amount of money across claims and automatic grants. The sum may be lower than the total
 * (the rest stays "not identified yet") but never higher.
 */
export function AllocationEditor({ totalAgorot, claims, grants, initial = [], onSubmit, submitLabel = "שמירת השיוך", pending, extra }: Props) {
  const [rows, setRows] = useState<Row[]>(() => (initial.length ? initial.map((r, i) => ({ key: i, target: toTarget(r), amount: r.amountAgorot })) : [{ key: 0, target: "", amount: null }]));
  const [nextKey, setNextKey] = useState(initial.length || 1);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const groupId = useId();

  const sum = rows.reduce((s, r) => s + (r.amount ?? 0), 0);
  const over = sum > totalAgorot;
  const left = totalAgorot - sum;

  const update = (key: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  function addRow() {
    setRows((rs) => [...rs, { key: nextKey, target: "", amount: left > 0 ? left : null }]);
    setNextKey((k) => k + 1);
  }

  async function submit() {
    const valid = rows.filter((r) => r.target && r.amount && r.amount > 0);
    if (rows.some((r) => (r.target && !r.amount) || (!r.target && r.amount))) {
      setError("לכל שורה צריך לבחור יעד ולהזין סכום.");
      return;
    }
    if (over) {
      setError(`הסכומים גדולים מהסכום שהתקבל (${formatMoney(totalAgorot)}).`);
      return;
    }
    setError(null);
    setBusy(true);
    const allocations: AllocationFormInput[] = valid.map((r) => {
      const [kind, ...rest] = r.target.split(":");
      const id = rest.join(":");
      return kind === "claim" ? { claimId: id, amountAgorot: r.amount as number } : { entitlementCode: id, amountAgorot: r.amount as number };
    });
    const err = await onSubmit(allocations);
    setBusy(false);
    if (err) setError(err);
  }

  return (
    <div className="flex flex-col gap-4" data-testid="allocation-editor">
      {rows.map((r, idx) => (
        <div key={r.key} className="flex flex-col gap-3 rounded-lg bg-muted/50 p-3 sm:flex-row sm:items-end">
          <FormField label={rows.length > 1 ? `יעד ${idx + 1}` : "יעד"} className="flex-1">
            {(p) => (
              <select
                {...p}
                value={r.target}
                onChange={(e) => {
                  const target = e.target.value;
                  update(r.key, { target, amount: r.amount ?? (left > 0 ? left : null) });
                }}
                className="h-12 w-full rounded-xl border border-input bg-field px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <option value="">בחירת יעד</option>
                {claims.length > 0 ? (
                  <optgroup label="בקשות החזר">
                    {claims.map((c) => (
                      <option key={c.id} value={`claim:${c.id}`}>
                        {c.label}
                        {c.remainingAgorot !== null ? ` · נותר ${formatMoney(c.remainingAgorot)}` : ""}
                      </option>
                    ))}
                  </optgroup>
                ) : null}
                {grants.length > 0 ? (
                  <optgroup label="מענקים אוטומטיים">
                    {grants.map((g) => (
                      <option key={g.code} value={`grant:${g.code}`}>
                        {g.label}
                      </option>
                    ))}
                  </optgroup>
                ) : null}
              </select>
            )}
          </FormField>
          <FormField label="סכום" className="sm:w-44">
            {(p) => <MoneyInput {...p} value={r.amount} onValueChange={(a) => update(r.key, { amount: a })} />}
          </FormField>
          {rows.length > 1 ? (
            <Button variant="ghost" size="icon" aria-label={`הסרת יעד ${idx + 1}`} onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}>
              <Trash2 aria-hidden="true" />
            </Button>
          ) : null}
        </div>
      ))}

      <p id={groupId} className={over ? "text-base font-medium text-attention" : "text-base text-muted-foreground"} aria-live="polite">
        {over ? (
          <>
            הסכומים גדולים מהסכום שהתקבל ב-<Money agorot={sum - totalAgorot} />.
          </>
        ) : (
          <>
            שויך <Money agorot={sum} /> מתוך <Money agorot={totalAgorot} />
            {left > 0 ? (
              <>
                {" "}
                · נשאר ללא שיוך <Money agorot={left} />
              </>
            ) : null}
          </>
        )}
      </p>

      {error ? (
        <p role="alert" className="rounded-lg surface-attention-soft px-3 py-2 text-base text-attention-soft-foreground">
          {error}
        </p>
      ) : null}

      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <Button size="lg" onClick={submit} disabled={busy || pending || over}>
          {busy ? "שומר…" : submitLabel}
        </Button>
        <Button variant="outline" size="lg" onClick={addRow} disabled={busy || pending}>
          <Plus aria-hidden="true" />
          פיצול ליעד נוסף
        </Button>
        {extra}
      </div>
    </div>
  );
}
