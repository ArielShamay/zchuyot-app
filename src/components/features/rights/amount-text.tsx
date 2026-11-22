import { Money, UnknownAmount } from "@/components/shared";
import { percentText, UNIT_LABELS, type AmountSummary } from "./labels";

/** One-line amount for a catalog entitlement. Unknown official data is stated, never replaced by a number. */
export function AmountText({ amount }: { amount: AmountSummary }) {
  switch (amount.kind) {
    case "unknown":
      return <UnknownAmount />;
    case "percent":
      return <bdi>{percentText(amount.basisPoints)}</bdi>;
    case "single":
      return (
        <span>
          <Money agorot={amount.agorot} /> <span className="text-muted-foreground">{UNIT_LABELS[amount.unit]}</span>
        </span>
      );
    case "range":
      return (
        <span>
          <Money agorot={amount.min} /> עד <Money agorot={amount.max} /> <span className="text-muted-foreground">({amount.count} תעריפים)</span>
        </span>
      );
  }
}
