"use client";

import { Lightbulb } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Money, notify } from "@/components/shared";
import { confirmLearnedRateAction } from "@/server/actions/providers";

type Props = {
  providerId: string;
  suggestion: { suggestedRateAgorot: number; observations: number; catalogMismatch: boolean; messageHe: string } | null;
  currentAgorot: number | null;
  canWrite: boolean;
};

/** Calm "נראה שהאגף מחזיר על X" card: confirm to update the expectations, or leave it for later. */
export function LearnedRateCard({ providerId, suggestion, currentAgorot, canWrite }: Props) {
  const router = useRouter();
  const [dismissed, setDismissed] = useState(false);
  const [busy, setBusy] = useState(false);

  async function apply(rate: number | null) {
    setBusy(true);
    try {
      const res = await confirmLearnedRateAction({ providerId, rateAgorot: rate });
      if (res.ok) {
        notify.saved(rate === null ? "ניקינו את התעריף שנלמד ✓" : "עדכנו את הצפי ✓");
        router.refresh();
      } else notify.error(res.error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {suggestion && !dismissed ? (
        <div className="flex flex-col gap-3 rounded-xl surface-accent p-4 text-accent-foreground" role="region" aria-label="הצעה לעדכון הצפי">
          <p className="flex items-start gap-2 text-base">
            <Lightbulb className="mt-1 size-5 shrink-0" aria-hidden="true" />
            <span>
              {suggestion.messageHe} <span className="whitespace-nowrap">(לפי {suggestion.observations} תשלומים)</span>
            </span>
          </p>
          <p className="text-base">
            תעריף מוצע ליחידה: <Money agorot={suggestion.suggestedRateAgorot} className="font-bold" />
          </p>
          {canWrite ? (
            <div className="flex flex-wrap gap-2">
              <Button type="button" disabled={busy} onClick={() => void apply(suggestion.suggestedRateAgorot)}>
                עדכון הצפי
              </Button>
              <Button type="button" variant="ghost" disabled={busy} onClick={() => setDismissed(true)}>
                לא עכשיו
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
      {currentAgorot !== null ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-card p-4 ring-1 ring-border">
          <p className="text-base">
            התעריף שנלמד ליחידה: <Money agorot={currentAgorot} className="font-bold text-brand-navy" />
          </p>
          {canWrite ? (
            <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => void apply(null)}>
              ניקוי התעריף
            </Button>
          ) : null}
        </div>
      ) : !suggestion ? (
        <p className="rounded-xl bg-card p-4 text-base text-muted-foreground ring-1 ring-border">
          אחרי כמה תשלומים מהאגף נוכל להציע כאן את התעריף שבפועל מוחזר, ולדייק את הצפי.
        </p>
      ) : null}
    </div>
  );
}
