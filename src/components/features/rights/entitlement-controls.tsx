"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { FormField, MoneyInput, notify, SegmentedChoice } from "@/components/shared";
import { setHouseholdEntitlementAction, startTrackingAction } from "@/server/actions/rights";

type State = "active" | "to_check" | "dismissed";

type Props = {
  code: string;
  initialState: "active" | "inactive" | "to_check" | "dismissed" | null;
  isWallet: boolean;
  walletBalanceAgorot: number | null;
  year: number;
  canWrite: boolean;
};

/** Household status of one entitlement: using / to check / not relevant, wallet balance, and "start tracking". */
export function EntitlementControls({ code, initialState, isWallet, walletBalanceAgorot, year, canWrite }: Props) {
  const router = useRouter();
  const [state, setState] = useState<State | null>(initialState === "inactive" ? null : initialState);
  const [balance, setBalance] = useState<number | null>(walletBalanceAgorot);
  const [pending, startTransition] = useTransition();

  function choose(next: State) {
    const prev = state;
    setState(next);
    startTransition(async () => {
      const res = await setHouseholdEntitlementAction({ code, state: next });
      if (res.ok) {
        notify.saved();
        router.refresh();
      } else {
        setState(prev);
        notify.error(res.error);
      }
    });
  }

  function saveBalance() {
    startTransition(async () => {
      const res = await setHouseholdEntitlementAction({ code, state: state ?? "active", walletBalanceAgorot: balance, walletYear: year });
      if (res.ok) {
        if (!state) setState("active");
        notify.saved("היתרה נשמרה ✓");
        router.refresh();
      } else notify.error(res.error);
    });
  }

  function track() {
    startTransition(async () => {
      const res = await startTrackingAction(code);
      if (res.ok) {
        setState("active");
        notify.saved(res.data.taskCreated ? "הזכות סומנה כבשימוש, ונפתחה משימה ✓" : "הזכות סומנה כבשימוש ✓");
        router.refresh();
      } else notify.error(res.error);
    });
  }

  return (
    <div className="flex flex-col gap-5" data-testid="entitlement-controls">
      {!canWrite ? <p className="rounded-lg bg-muted px-3 py-2 text-base">יש לך הרשאת צפייה בלבד, ולכן אי אפשר לשנות את הסטטוס.</p> : null}
      <FormField label="איפה זה עומד אצלי" group>
        <SegmentedChoice
          aria-label="סטטוס הזכות במשק הבית"
          value={state}
          onValueChange={choose}
          options={[
            { value: "active", label: "אני משתמש בזה", disabled: !canWrite || pending },
            { value: "to_check", label: "לבדיקה", disabled: !canWrite || pending },
            { value: "dismissed", label: "לא רלוונטי עבורי", disabled: !canWrite || pending },
          ]}
        />
      </FormField>

      {isWallet ? (
        <div className="flex flex-col gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
          <FormField label={`יתרה נוכחית בארנק השנתי (${year})`} description="אפשר לעדכן אחרי כל שימוש. אם לא ידוע, אפשר להשאיר ריק." showOptional>
            {(p) => <MoneyInput {...p} value={balance} onValueChange={setBalance} disabled={!canWrite} />}
          </FormField>
          <Button variant="secondary" size="lg" onClick={saveBalance} disabled={!canWrite || pending} className="self-start">
            שמירת היתרה
          </Button>
        </div>
      ) : null}

      {state === "active" ? (
        <p className="text-base">
          הזכות מסומנת כבשימוש. <Link href="/tasks" className="font-medium text-primary underline underline-offset-4">למשימות</Link>
        </p>
      ) : (
        <Button size="lg" onClick={track} disabled={!canWrite || pending} className="w-full sm:w-auto">
          התחל לעקוב
        </Button>
      )}
    </div>
  );
}
