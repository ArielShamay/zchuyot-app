import { SourceCitation } from "@/components/shared";
import { loadColumnsExplainer } from "./data";

/** "איך קוראים את התלוש": the official explanation of the payslip columns, with its citation. */
export async function PayslipColumnsHelp() {
  const info = await loadColumnsExplainer();
  if (!info) return null;
  const first = info.quotes.find((q) => q.url);
  const fetchedAt = info.quotes.reduce<Date | null>((acc, q) => (q.fetchedAt && (!acc || q.fetchedAt > acc) ? q.fetchedAt : acc), null);
  return (
    <details className="rounded-xl bg-card ring-1 ring-foreground/10" data-testid="payslip-columns-help">
      <summary className="flex min-h-12 cursor-pointer items-center px-4 text-base font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
        איך קוראים את התלוש (שוטף, הפרשים, העברה לבנק)
      </summary>
      <div className="flex flex-col gap-3 px-4 pb-4">
        {info.summary ? <p className="max-w-prose text-base">{info.summary}</p> : null}
        {info.quotes.length > 0 ? (
          <ul className="list-disc ps-5 text-base text-muted-foreground">
            {info.quotes.map((q) => (
              <li key={q.id}>{q.quote}</li>
            ))}
          </ul>
        ) : null}
        {first ? <SourceCitation url={first.url} title={first.title ?? undefined} fetchedAt={fetchedAt ?? new Date()} /> : null}
      </div>
    </details>
  );
}
