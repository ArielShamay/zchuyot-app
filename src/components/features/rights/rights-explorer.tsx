"use client";

import { ChevronDown, Search, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { EmptyState, FormField } from "@/components/shared";
import { AmountText } from "./amount-text";
import { AREA_LABELS, paymentModelLabel, paymentModelPlain } from "./labels";
import type { RightsItem } from "./data";

const GROUPS = [
  { key: "in_use", title: "אני כבר משתמש", empty: "עוד לא סימנו זכויות שאתם משתמשים בהן." },
  { key: "likely_eligible", title: "כנראה מגיע לי ועוד לא מימשתי", empty: "אין כרגע זכויות בקבוצה הזו." },
  { key: "needs_check", title: "לבדיקה", empty: "אין כרגע זכויות לבדיקה." },
] as const;

function matches(i: RightsItem, q: string) {
  if (!q) return true;
  const hay = `${i.name} ${i.summary} ${i.areaLabel}`.toLowerCase();
  return q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => hay.includes(w));
}

/** Keeps the filters in the URL (shareable) without a server round trip. */
function syncUrl(q: string, area: string) {
  try {
    const url = new URL(window.location.href);
    if (q.trim()) url.searchParams.set("q", q);
    else url.searchParams.delete("q");
    if (area !== "all") url.searchParams.set("area", area);
    else url.searchParams.delete("area");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  } catch {
    /* no history API: the filters simply stay local */
  }
}

export function RightsExplorer({ items, initialQ = "", initialArea = "all" }: { items: RightsItem[]; initialQ?: string; initialArea?: string }) {
  const areas = useMemo(() => [...new Set(items.map((i) => i.area))].sort((a, b) => (AREA_LABELS[a] ?? a).localeCompare(AREA_LABELS[b] ?? b, "he")), [items]);
  const [q, setQ] = useState(initialQ);
  const [area, setArea] = useState(initialArea !== "all" && areas.includes(initialArea) ? initialArea : "all");
  const update = (nextQ: string, nextArea: string) => {
    setQ(nextQ);
    setArea(nextArea);
    syncUrl(nextQ, nextArea);
  };
  const visible = useMemo(() => items.filter((i) => (area === "all" ? i.area !== "process" : i.area === area) && matches(i, q)), [items, q, area]);

  const byStatus = (s: string) => visible.filter((i) => i.status === s);
  const notRelevant = byStatus("not_eligible");

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <FormField label="חיפוש" className="flex-1">
          {(p) => (
            <div className="relative">
              <Search className="pointer-events-none absolute start-3 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input {...p} type="search" variant="search" className="ps-11" placeholder="למשל: צהרון, טיפול, מענק" value={q} onChange={(e) => update(e.target.value, area)} />
            </div>
          )}
        </FormField>
        <FormField label="תחום" className="sm:w-60">
          {(p) => (
            <select
              {...p}
              value={area}
              onChange={(e) => update(q, e.target.value)}
              className="h-12 w-full rounded-xl border border-input bg-field px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <option value="all">כל התחומים</option>
              {areas.map((a) => (
                <option key={a} value={a}>
                  {AREA_LABELS[a] ?? a}
                </option>
              ))}
            </select>
          )}
        </FormField>
      </div>

      {area === "process" ? (
        <Group title="הסברים ותהליכים" items={visible} empty="לא נמצאו תוצאות." />
      ) : (
        <>
          {GROUPS.map((g) => (
            <Group key={g.key} title={g.title} items={byStatus(g.key)} empty={q || area !== "all" ? "לא נמצאו תוצאות." : g.empty} />
          ))}
          <Collapsible>
            <CollapsibleTrigger className="group flex min-h-12 w-full items-center justify-between rounded-lg px-1 text-start text-xl font-bold text-brand-ink outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
              <span>
                לא רלוונטי כרגע <span className="text-base font-normal text-muted-foreground">({notRelevant.length})</span>
              </span>
              <ChevronDown className="size-5 transition-transform group-data-[state=open]:rotate-180" aria-hidden="true" />
            </CollapsibleTrigger>
            <CollapsibleContent>
              <p className="mb-3 text-base text-muted-foreground">לפי הפרטים שהזנת, אלה כנראה לא מתאימות כרגע. אם הפרופיל ישתנה, הרשימה תתעדכן.</p>
              <CardList items={notRelevant} />
            </CollapsibleContent>
          </Collapsible>
        </>
      )}
    </div>
  );
}

function Group({ title, items, empty }: { title: string; items: RightsItem[]; empty: string }) {
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <h2 className="text-xl font-bold text-brand-ink">
        {title} <span className="text-base font-normal text-muted-foreground">({items.length})</span>
      </h2>
      {items.length === 0 ? <p className="rounded-[12px] bg-card px-4 py-5 text-base text-muted-foreground ring-1 ring-border">{empty}</p> : <CardList items={items} />}
    </section>
  );
}

function CardList({ items }: { items: RightsItem[] }) {
  if (items.length === 0) return <EmptyState title="אין כאן כלום כרגע" />;
  return (
    <ul className="grid gap-3 md:grid-cols-2">
      {items.map((i) => (
        <li key={i.code}>
          <RightCard item={i} />
        </li>
      ))}
    </ul>
  );
}

function RightCard({ item: i }: { item: RightsItem }) {
  return (
    <article className="relative flex h-full flex-col gap-2 rounded-[12px] bg-card p-4 ring-1 ring-border transition-colors focus-within:ring-2 focus-within:ring-ring hover:bg-secondary/50" data-testid="right-card">
      <div className="flex items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full surface-accent text-primary">
          <ShieldCheck className="size-5" aria-hidden="true" />
        </span>
        <p className="text-sm text-muted-foreground">{i.areaLabel}</p>
      </div>
      <h3 className="text-lg leading-snug font-bold text-brand-ink">
        <Link href={`/rights/${i.code}`} className="outline-none after:absolute after:inset-0 after:rounded-[12px]">
          {i.name}
        </Link>
      </h3>
      {i.summary ? <p className="line-clamp-2 text-base">{i.summary}</p> : null}
      <p className="text-sm">
        <span className="font-medium">{paymentModelLabel(i.paymentModel)}:</span> <span className="text-muted-foreground">{paymentModelPlain(i.paymentModel)}</span>
      </p>
      <p className="text-base font-bold text-brand-navy">
        <span className="text-sm font-normal text-muted-foreground">סכום: </span>
        <AmountText amount={i.amount} />
      </p>
      {i.reasons.length > 0 ? (
        <ul className="list-disc ps-5 text-sm text-muted-foreground">
          {i.reasons.slice(0, 2).map((r, idx) => (
            <li key={idx}>{r}</li>
          ))}
        </ul>
      ) : null}
      {i.householdState === "dismissed" ? <p className="text-sm text-muted-foreground">סימנת אותה כלא רלוונטית.</p> : null}
    </article>
  );
}
