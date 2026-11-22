"use client";

import { ChevronDown, ExternalLink, ShieldCheck } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";
import { formatDate, type DateLike } from "./format";

type Props = {
  url: string;
  /** When we last fetched/verified the page. */
  fetchedAt: DateLike;
  /** Verbatim excerpt from the source; shown collapsed. */
  quote?: string;
  /** Link text. Default: the host name. */
  title?: string;
  className?: string;
};

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** Official source link + "נבדק ב-18.11.2026" + optional collapsible quote. Every official figure needs one. */
export function SourceCitation({ url, fetchedAt, quote, title, className }: Props) {
  return (
    <div data-slot="source-citation" className={cn("flex flex-col gap-1 text-sm text-muted-foreground", className)}>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />
        <span>מקור:</span>
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-8 items-center gap-1 font-medium text-primary underline underline-offset-4"
        >
          {title ?? hostOf(url)}
          <ExternalLink className="size-3.5" aria-hidden="true" />
          <span className="sr-only">(נפתח בלשונית חדשה)</span>
        </a>
        <span>· נבדק ב-{formatDate(fetchedAt)}</span>
      </p>
      {quote ? (
        <Collapsible>
          <CollapsibleTrigger className="group inline-flex min-h-10 items-center gap-1 rounded-md font-medium text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
            הצגת הציטוט מהמקור
            <ChevronDown
              className="size-4 transition-transform group-data-[state=open]:rotate-180"
              aria-hidden="true"
            />
          </CollapsibleTrigger>
          <CollapsibleContent>
            <blockquote className="mt-1 border-s-4 border-border ps-3 text-base text-foreground">{quote}</blockquote>
          </CollapsibleContent>
        </Collapsible>
      ) : null}
    </div>
  );
}
