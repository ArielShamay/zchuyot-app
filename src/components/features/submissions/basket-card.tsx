"use client";

import { AlertCircle, ChevronDown, CircleCheck, Download, ExternalLink, FileWarning } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import {
  DateInput,
  FormField,
  Money,
  UnknownAmount,
  formatDate,
  formatDateTime,
  formatReceipts,
  notify,
  SourceCitation,
} from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { CopyButton } from "@/components/features/claims/copy-button";
import {
  CLAIM_CHANNELS,
  CLAIM_CHANNEL_LABEL,
  periodText,
  type ClaimChannel,
} from "@/components/features/claims/labels";
import { NativeSelect } from "@/components/features/claims/native-select";
import { markBasketSubmittedAction } from "@/server/actions/submissions";
import type { BasketView } from "./types";

const PERSONAL_AREA_URL = "https://myshikum.mod.gov.il";

function useChecked(storageKey: string) {
  const [checked, setChecked] = useState<Record<number, boolean>>({});
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- restoring a per-device convenience after hydration
      if (raw) setChecked(JSON.parse(raw) as Record<number, boolean>);
    } catch {
      /* storage may be unavailable; the checklist then just starts empty */
    }
  }, [storageKey]);
  const toggle = (i: number, value: boolean) => {
    setChecked((prev) => {
      const next = { ...prev, [i]: value };
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  };
  return [checked, toggle] as const;
}

export function BasketCard({ basket, today }: { basket: BasketView; today: string }) {
  const [checked, toggle] = useChecked(`zchuyot:basket:${basket.key}`);
  const [dialogOpen, setDialogOpen] = useState(false);

  const missingFiles = basket.receipts.filter((r) => !r.hasFile).length;
  const unsupported = basket.receipts.reduce((s, r) => s + r.unsupportedFiles, 0);
  const mergeable = basket.receipts.reduce((s, r) => s + r.mergeableFiles, 0);
  const ticked = basket.checklist.filter((_, i) => checked[i]).length;
  const headingId = `basket-${basket.key.replace(/[^a-z0-9]/gi, "")}`;
  const pdfHref = `/api/submissions/pdf?${new URLSearchParams({
    providerId: basket.providerId,
    entitlementId: basket.entitlementId,
    month: basket.month,
  }).toString()}`;

  return (
    <article
      aria-labelledby={headingId}
      data-slot="basket-card"
      data-basket={basket.key}
      className="flex flex-col gap-5 rounded-xl bg-card p-4 ring-1 ring-border"
    >
      <header className="flex flex-col gap-1">
        <h2 id={headingId} className="text-xl font-bold text-brand-ink">
          {basket.providerName}
        </h2>
        <p className="text-base text-muted-foreground">
          {basket.entitlementName} · {periodText(basket.month)} · {formatReceipts(basket.receipts.length)}
        </p>
      </header>

      <dl className="grid grid-cols-2 gap-3 rounded-xl bg-muted p-3 text-center">
        <div className="flex flex-col gap-1">
          <dt className="text-sm text-muted-foreground">סכום הבקשה</dt>
          <dd className="text-xl font-bold text-brand-navy">
            <Money agorot={basket.requestedAgorot} />
          </dd>
        </div>
        <div className="flex flex-col gap-1">
          <dt className="text-sm text-muted-foreground">החזר צפוי</dt>
          <dd className="text-xl font-bold text-brand-navy">
            {basket.expectedAgorot === null ? <UnknownAmount reason="עוד לא ידוע" className="text-base font-normal" /> : <Money agorot={basket.expectedAgorot} />}
          </dd>
        </div>
      </dl>
      {basket.unknownCount > 0 ? (
        <p className="-mt-2 text-sm text-muted-foreground">
          בחלק מהקבלות ({basket.unknownCount}) התעריף הרשמי עוד לא ידוע, ולכן אין סכום צפוי כולל.
        </p>
      ) : null}

      {/* Receipts */}
      <section aria-label="הקבלות בסל" className="flex flex-col gap-2">
        <h3 className="text-base font-bold text-brand-ink">הקבלות בסל</h3>
        <ul className="divide-y overflow-hidden rounded-lg ring-1 ring-border">
          {basket.receipts.map((r) => (
            <li key={r.id} data-slot="basket-receipt" className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2.5">
              <span className="flex flex-col">
                <span className="text-base font-medium">
                  <span className="text-sm font-semibold text-muted-foreground tabular-nums">#{r.serial}</span> {formatDate(r.serviceDate)}
                  {r.memberName ? <span className="font-normal"> · {r.memberName}</span> : null}
                  {r.receiptNumber ? <span className="font-normal text-muted-foreground"> · קבלה {r.receiptNumber}</span> : null}
                </span>
                <span className="text-sm text-muted-foreground">נרשם {formatDateTime(r.createdAt)}</span>
                {!r.hasFile ? (
                  <span className="inline-flex items-center gap-1 text-sm text-attention">
                    <FileWarning className="size-4" aria-hidden="true" />
                    אין קובץ מצורף לקבלה
                  </span>
                ) : r.unsupportedFiles > 0 ? (
                  <span className="inline-flex items-center gap-1 text-sm text-attention">
                    <AlertCircle className="size-4" aria-hidden="true" />
                    קובץ בפורמט שלא נכלל ב-PDF
                  </span>
                ) : null}
              </span>
              <Money agorot={r.amountAgorot} className="text-base font-bold text-brand-navy" />
            </li>
          ))}
        </ul>
        {missingFiles > 0 ? (
          <p className="rounded-lg surface-attention-soft px-3 py-2 text-base text-attention-soft-foreground">
            {missingFiles === 1 ? "לקבלה אחת" : `ל-${missingFiles} קבלות`} אין קובץ מצורף. כדאי לצלם או להעלות אותן לפני ההגשה, אפשר מעמוד הקבלה.
          </p>
        ) : null}
      </section>

      {/* Checklist */}
      {basket.checklist.length > 0 ? (
        <section aria-labelledby={`${headingId}-check`} className="flex flex-col gap-1">
          <div className="flex items-baseline justify-between gap-3">
            <h3 id={`${headingId}-check`} className="text-base font-bold text-brand-ink">
              מסמכים להכין
            </h3>
            <p className="text-sm text-muted-foreground" aria-live="polite">
              {ticked} מתוך {basket.checklist.length}
            </p>
          </div>
          <ul className="flex flex-col">
            {basket.checklist.map((item, i) => (
              <li key={i}>
                <label className="flex min-h-12 cursor-pointer items-start gap-3 rounded-lg px-1 py-2.5 hover:bg-muted/50">
                  <Checkbox checked={Boolean(checked[i])} onCheckedChange={(v) => toggle(i, v === true)} className="mt-0.5" />
                  <span className="text-base">{item}</span>
                </label>
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted-foreground">הסימונים נשמרים במכשיר הזה בלבד.</p>
        </section>
      ) : null}

      {/* How to submit */}
      <Collapsible>
        <CollapsibleTrigger className="group flex min-h-12 w-full items-center justify-between gap-2 rounded-lg px-1 text-base font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          איך מגישים
          <ChevronDown className="size-5 transition-transform group-data-[state=open]:rotate-180" aria-hidden="true" />
        </CollapsibleTrigger>
        <CollapsibleContent className="flex flex-col gap-3 pt-1">
          {basket.submissionChannelHe ? (
            <p className="text-base">
              <span className="font-medium">ערוץ הגשה:</span> {basket.submissionChannelHe}
            </p>
          ) : null}
          {basket.howToApplyHe ? (
            <p className="text-base whitespace-pre-line">{basket.howToApplyHe}</p>
          ) : (
            <p className="text-base text-muted-foreground">לא פורסם באתר הרשמי מדריך הגשה לזכות הזו.</p>
          )}
          {basket.citation ? (
            basket.citation.fetchedAt ? (
              <SourceCitation
                url={basket.citation.url}
                fetchedAt={basket.citation.fetchedAt}
                title={basket.citation.title ?? undefined}
                quote={basket.citation.quote ?? undefined}
              />
            ) : (
              <p className="text-sm text-muted-foreground">
                מקור:{" "}
                <a href={basket.citation.url} target="_blank" rel="noopener noreferrer" className="font-medium text-primary underline underline-offset-4">
                  {basket.citation.title ?? basket.citation.url}
                </a>
              </p>
            )
          ) : null}
          {basket.showPersonalAreaButton ? (
            <Button asChild variant="outline" className="w-full sm:w-fit">
              <a href={PERSONAL_AREA_URL} target="_blank" rel="noopener noreferrer">
                <ExternalLink aria-hidden="true" />
                פתיחת האזור האישי באתר האגף
                <span className="sr-only">(נפתח בלשונית חדשה)</span>
              </a>
            </Button>
          ) : null}
        </CollapsibleContent>
      </Collapsible>

      {/* Copy text */}
      <Collapsible>
        <CollapsibleTrigger className="group flex min-h-12 w-full items-center justify-between gap-2 rounded-lg px-1 text-base font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          טקסט מוכן לשדה התיאור
          <ChevronDown className="size-5 transition-transform group-data-[state=open]:rotate-180" aria-hidden="true" />
        </CollapsibleTrigger>
        <CollapsibleContent className="flex flex-col gap-2 pt-1">
          <pre dir="rtl" className="rounded-lg bg-muted/50 p-3 font-sans text-base whitespace-pre-wrap">
            {basket.copyText}
          </pre>
          <CopyButton text={basket.copyText} label="העתקת הטקסט" className="w-full sm:w-fit" />
        </CollapsibleContent>
      </Collapsible>

      {/* PDF */}
      <section aria-labelledby={`${headingId}-pdf`} className="flex flex-col gap-2">
        <h3 id={`${headingId}-pdf`} className="text-base font-bold text-brand-ink">
          קובץ אחד להעלאה
        </h3>
        {mergeable > 0 ? (
          <Button asChild variant="outline" className="w-full sm:w-fit">
            <a href={pdfHref} download>
              <Download aria-hidden="true" />
              הורדת PDF מאוחד
            </a>
          </Button>
        ) : (
          <p className="text-base text-muted-foreground">עוד אין קבצים שאפשר לאחד. אחרי שמצרפים קבצי קבלות, יהיה כאן PDF אחד מוכן.</p>
        )}
        {mergeable > 0 ? (
          <p className="text-sm text-muted-foreground">בראש הקובץ יש דף סיכום בעברית: תאריך, מספר קבלה וסכום לכל קבלה, וסה״כ.</p>
        ) : null}
        {unsupported > 0 ? (
          <p className="text-sm text-attention">
            {unsupported === 1 ? "קובץ אחד" : `${unsupported} קבצים`} בפורמט WebP או HEIC לא ייכללו ב-PDF. אפשר להמיר ל-JPG ולהעלות מחדש.
          </p>
        ) : null}
      </section>

      <Button size="lg" className="w-full" onClick={() => setDialogOpen(true)}>
        <CircleCheck aria-hidden="true" />
        הגשתי ✓
      </Button>
      <SubmittedDialog basket={basket} today={today} open={dialogOpen} onOpenChange={setDialogOpen} missingFiles={missingFiles} />
    </article>
  );
}

function SubmittedDialog({
  basket,
  today,
  open,
  onOpenChange,
  missingFiles,
}: {
  basket: BasketView;
  today: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  missingFiles: number;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [on, setOn] = useState(today);
  const [channel, setChannel] = useState<ClaimChannel>(basket.defaultChannel);
  const [reference, setReference] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    if (!on) return setError("אפשר להקליד תאריך כך: 31.12.2026, או לבחור מלוח השנה.");
    setError(null);
    startTransition(async () => {
      const res = await markBasketSubmittedAction({
        providerId: basket.providerId,
        entitlementId: basket.entitlementId,
        month: basket.month,
        on,
        channel,
        modReferenceNumber: reference,
      });
      if (res.ok) {
        notify.success("מעולה, הבקשה סומנה כמוגשת ✓");
        onOpenChange(false);
        router.push(`/claims/${res.data.claimId}`);
      } else setError(res.error);
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-lg font-bold text-brand-ink">הגשת את הבקשה?</DialogTitle>
          <DialogDescription className="text-base">
            {basket.providerName}, {periodText(basket.month)}. נתחיל לעקוב אחרי הבקשה ונזכיר לך אם היא מתעכבת.
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <FormField label="מתי הגשת" required>
            {(p) => <DateInput {...p} value={on} onValueChange={setOn} max={today} />}
          </FormField>
          <FormField label="איפה הגשת">
            {(p) => (
              <NativeSelect {...p} value={channel} onChange={(e) => setChannel(e.target.value as ClaimChannel)}>
                {CLAIM_CHANNELS.map((c) => (
                  <option key={c} value={c}>
                    {CLAIM_CHANNEL_LABEL[c]}
                  </option>
                ))}
              </NativeSelect>
            )}
          </FormField>
          <FormField label="מספר פנייה מהאגף" showOptional description="אם עוד אין, אפשר להוסיף אותו אחר כך.">
            {(p) => <Input {...p} value={reference} onChange={(e) => setReference(e.target.value)} maxLength={60} inputMode="text" dir="ltr" className="text-start" />}
          </FormField>
          {missingFiles > 0 ? (
            <p className="rounded-lg surface-attention-soft px-3 py-2 text-base text-attention-soft-foreground">
              שימו לב: {missingFiles === 1 ? "לקבלה אחת" : `ל-${missingFiles} קבלות`} אין קובץ מצורף. אפשר להמשיך, וגם להשלים אחר כך.
            </p>
          ) : null}
          {error ? (
            <p role="alert" className="rounded-lg surface-attention-soft px-3 py-2 text-base text-attention-soft-foreground">
              {error}
            </p>
          ) : null}
          <DialogFooter className="gap-2 sm:flex-row-reverse sm:justify-start">
            <Button type="submit" size="lg" disabled={pending}>
              {pending ? "שומר…" : "כן, הגשתי"}
            </Button>
            <Button type="button" variant="ghost" size="lg" onClick={() => onOpenChange(false)}>
              עוד לא
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
