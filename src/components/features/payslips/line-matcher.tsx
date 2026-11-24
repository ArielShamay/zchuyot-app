"use client";

import { CircleCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Money, notify } from "@/components/shared";
import { dismissPayslipLineAction, matchPayslipLineAction } from "@/server/actions/payslips";
import { AllocationEditor } from "@/components/features/money/allocation-editor";
import type { ClaimOption, GrantOption } from "@/components/features/money/data";
import type { SuggestionView } from "./data";

/** Conflict returned by the server when the line was already matched (double click). Treated as done. */
const ALREADY_MATCHED = "השורה הזו כבר הותאמה.";

export type LineView = { id: string; code: string | null; codeLabel: string | null; label: string; currentAgorot: number; diffAgorot: number; matched: boolean };

type Props = { line: LineView; suggestions: SuggestionView[]; claims: ClaimOption[]; grants: GrantOption[]; canWrite: boolean };

const confidenceText = (c: number) => (c >= 0.85 ? "התאמה סבירה מאוד" : c >= 0.6 ? "התאמה סבירה" : "אולי מתאים");

export function LineMatcher({ line, suggestions, claims, grants, canWrite }: Props) {
  const router = useRouter();
  const [manual, setManual] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const actionable = !line.matched && line.currentAgorot > 0;

  function applySuggestion(s: SuggestionView) {
    setError(null);
    startTransition(async () => {
      const res = await matchPayslipLineAction({
        lineId: line.id,
        allocations: s.targets.map((t) => (t.type === "claim" ? { claimId: t.id, amountAgorot: t.amountAgorot } : { entitlementCode: t.entitlementCode, amountAgorot: t.amountAgorot })),
      });
      if (res.ok) {
        notify.saved("ההתאמה נשמרה ✓");
        router.refresh();
      } else if (res.error === ALREADY_MATCHED) {
        router.refresh(); // double click: the line is already matched, just show the current state
      } else setError(res.error);
    });
  }

  function dismiss() {
    setError(null);
    startTransition(async () => {
      const res = await dismissPayslipLineAction(line.id);
      if (res.ok) {
        notify.saved("סומן כלא קשור להחזר ✓");
        router.refresh();
      } else setError(res.error);
    });
  }

  return (
    <li className="flex flex-col gap-3 rounded-[12px] bg-card p-4 ring-1 ring-border" data-testid="payslip-line" data-matched={line.matched ? "true" : "false"}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <h3 className="text-base font-bold text-brand-ink">{line.label}</h3>
          <p className="text-sm text-muted-foreground">{line.code ? `קוד ${line.code}${line.codeLabel ? ` · ${line.codeLabel}` : ""}` : "ללא קוד"}</p>
        </div>
        <dl className="flex gap-5 text-end">
          <div>
            <dt className="text-sm text-muted-foreground">שוטף</dt>
            <dd className="text-lg font-bold text-brand-navy">
              <Money agorot={line.currentAgorot} />
            </dd>
          </div>
          {line.diffAgorot !== 0 ? (
            <div>
              <dt className="text-sm text-muted-foreground">הפרשים</dt>
              <dd className="text-lg font-bold text-brand-navy">
                <Money agorot={line.diffAgorot} sign />
              </dd>
            </div>
          ) : null}
        </dl>
      </div>

      {line.matched ? (
        <p className="inline-flex items-center gap-1.5 text-base font-medium text-success">
          <CircleCheck className="size-5" aria-hidden="true" />
          טופל
        </p>
      ) : !actionable ? (
        <p className="text-base text-muted-foreground">אין סכום חיובי בשורה הזו, ולכן אין צורך בהתאמה.</p>
      ) : (
        <>
          {suggestions.length > 0 ? (
            <ul className="flex flex-col gap-3" aria-label="הצעות להתאמה">
              {suggestions.map((s, i) => (
                <li key={i} className="flex flex-col gap-2 rounded-[12px] bg-accent/60 p-3">
                  <p className="text-sm font-medium text-accent-foreground">{confidenceText(s.confidence)}</p>
                  <p className="text-base">{s.reasonHe}</p>
                  <ul className="text-base">
                    {s.targets.map((t, j) => (
                      <li key={j} className="flex justify-between gap-3">
                        <span>{t.label}</span>
                        <Money agorot={t.amountAgorot} />
                      </li>
                    ))}
                  </ul>
                  {canWrite ? (
                    <Button size="lg" className="self-start" onClick={() => applySuggestion(s)} disabled={pending}>
                      אישור ההתאמה
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-base text-muted-foreground">לא מצאנו התאמה אוטומטית. אפשר לשייך ידנית, או לסמן שהשורה לא קשורה להחזר.</p>
          )}

          {canWrite ? (
            manual ? (
              <AllocationEditor
                totalAgorot={line.currentAgorot}
                claims={claims}
                grants={grants}
                submitLabel="אישור השיוך"
                pending={pending}
                onSubmit={async (allocations) => {
                  const res = await matchPayslipLineAction({ lineId: line.id, allocations });
                  if (!res.ok && res.error !== ALREADY_MATCHED) return res.error;
                  if (res.ok) notify.saved("ההתאמה נשמרה ✓");
                  router.refresh();
                  return null;
                }}
                extra={
                  <Button variant="ghost" size="lg" onClick={() => setManual(false)}>
                    סגירה
                  </Button>
                }
              />
            ) : (
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="lg" onClick={() => setManual(true)} disabled={pending}>
                  שיוך ידני או פיצול
                </Button>
                <Button variant="ghost" size="lg" onClick={dismiss} disabled={pending}>
                  לא קשור להחזר
                </Button>
              </div>
            )
          ) : null}
          {error ? (
            <p role="alert" className="rounded-lg surface-attention-soft px-3 py-2 text-base text-attention-soft-foreground">
              {error}
            </p>
          ) : null}
        </>
      )}
    </li>
  );
}
