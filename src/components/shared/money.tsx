import { CircleCheck, HelpCircle } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { formatMoney, type MoneyFormatOptions } from "./format";

export const UNKNOWN_AMOUNT_TEXT = "לא פורסם באתר הרשמי";

type MoneyProps = MoneyFormatOptions & {
  /** Integer agorot. null/undefined renders <UnknownAmount/> (we never invent numbers). */
  agorot: number | null | undefined;
  className?: string;
  /** Text for unknown amounts. */
  unknownReason?: string;
};

/** ILS amount in he-IL, e.g. 1,524 ₪. Isolated with <bdi> so it renders correctly inside any sentence. */
export function Money({ agorot, sign, fraction, className, unknownReason }: MoneyProps) {
  if (agorot === null || agorot === undefined || Number.isNaN(agorot)) {
    return <UnknownAmount reason={unknownReason} className={className} />;
  }
  return (
    <bdi className={cn("tabular-nums", className)} data-slot="money">
      {formatMoney(agorot, { sign, fraction })}
    </bdi>
  );
}

/** "לא פורסם באתר הרשמי" - for amounts the official source does not publish. */
export function UnknownAmount({ reason = UNKNOWN_AMOUNT_TEXT, className }: { reason?: string; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 text-muted-foreground", className)} data-slot="unknown-amount">
      <HelpCircle className="size-4 shrink-0" aria-hidden="true" />
      <span>{reason}</span>
    </span>
  );
}

type TrioProps = {
  requested: number | null | undefined;
  expected: number | null | undefined;
  received: number | null | undefined;
  /** received - expected. Computed when both are known and `gap` is omitted. */
  gap?: number | null;
  /** Reason chip text, e.g. "תקרת תעריף". */
  gapReason?: ReactNode;
  /** Explained gaps look calm/neutral; unexplained gaps use amber. Default true when a reason exists. */
  gapExplained?: boolean;
  labels?: { requested?: string; expected?: string; received?: string; gap?: string };
  className?: string;
};

/** "ביקשתי / צפוי / התקבל" block with the gap and its reason. */
export function MoneyTrio({
  requested,
  expected,
  received,
  gap,
  gapReason,
  gapExplained,
  labels,
  className,
}: TrioProps) {
  const l = { requested: "ביקשתי", expected: "צפוי", received: "התקבל", gap: "פער", ...labels };
  const computedGap =
    gap !== undefined
      ? gap
      : typeof expected === "number" && typeof received === "number"
        ? received - expected
        : null;
  const explained = gapExplained ?? Boolean(gapReason);
  const items: [string, number | null | undefined][] = [
    [l.requested, requested],
    [l.expected, expected],
    [l.received, received],
  ];
  return (
    <div className={cn("rounded-xl bg-card p-4 ring-1 ring-foreground/10", className)} data-slot="money-trio">
      <dl className="grid grid-cols-3 gap-2 text-center">
        {items.map(([label, value]) => (
          <div key={label} className="flex min-w-0 flex-col gap-1">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="text-lg font-bold leading-tight">
              {value === null || value === undefined ? (
                <span className="text-base font-normal text-muted-foreground">עוד לא ידוע</span>
              ) : (
                <Money agorot={value} />
              )}
            </dd>
          </div>
        ))}
      </dl>
      {computedGap !== null && computedGap !== undefined ? (
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2 border-t pt-3 text-sm">
          {computedGap === 0 ? (
            <span className="inline-flex items-center gap-1 font-medium text-success">
              <CircleCheck className="size-4" aria-hidden="true" />
              אין פער
            </span>
          ) : (
            <>
              <span className="text-muted-foreground">{l.gap}:</span>
              <Money agorot={computedGap} sign className="font-semibold" />
              {gapReason ? (
                <span
                  className={cn(
                    "rounded-full px-2.5 py-0.5 font-medium",
                    explained ? "bg-secondary text-secondary-foreground" : "surface-attention-soft text-attention-soft-foreground",
                  )}
                >
                  {gapReason}
                </span>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
