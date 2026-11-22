import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { Money, UnknownAmount } from "@/components/shared";
import { CELL } from "./claim-list-row";
import { CLAIM_SECTION_COLOR, CLAIM_SECTION_DESCRIPTION, CLAIM_SECTION_TITLE, type ClaimSection } from "./labels";

type Props = {
  section: ClaimSection;
  count: number;
  totalPaidAgorot: number;
  /** Sum of the expected amounts that are known. */
  totalExpectedAgorot: number;
  /** How many claims have no expected amount yet. */
  unknownExpected: number;
  /** Where "+ הוספת בקשה" goes. */
  addHref: string;
  /** <ClaimListRow/> elements. */
  children: ReactNode;
};

const HEAD = "px-3 py-3 text-start text-[13px] font-semibold text-muted-foreground";

/** One stage group: coloured heading, an accessible table (cards on mobile) and a totals row. */
export function ClaimsGroup({ section, count, totalPaidAgorot, totalExpectedAgorot, unknownExpected, addHref, children }: Props) {
  const color = CLAIM_SECTION_COLOR[section];
  const known = count - unknownExpected;
  return (
    <section aria-labelledby={`sec-${section}`} className="flex flex-col gap-3" data-section={section}>
      <div className="flex items-center gap-2.5 px-1">
        <span aria-hidden="true" className="size-3.5 shrink-0 rounded-[4px]" style={{ backgroundColor: color.bar }} />
        <h2
          id={`sec-${section}`}
          className="text-xl font-bold text-[var(--hd)]"
          style={{ "--hd": color.heading } as CSSProperties}
        >
          {CLAIM_SECTION_TITLE[section]}
        </h2>
        <span className="text-base text-muted-foreground">({count})</span>
      </div>
      <div className="overflow-x-auto md:rounded-[10px] md:border md:border-border">
        <table role="table" className="block w-full md:table md:min-w-[860px] md:border-collapse">
          <caption className="sr-only">
            {CLAIM_SECTION_TITLE[section]}: {CLAIM_SECTION_DESCRIPTION[section]}
          </caption>
          <thead role="rowgroup" className="hidden md:table-header-group">
            <tr role="row" className="bg-muted">
              <th scope="col" className={HEAD}>
                בקשה
              </th>
              <th scope="col" className={HEAD}>
                ספק
              </th>
              <th scope="col" className={HEAD}>
                תאריך
              </th>
              <th scope="col" className={HEAD}>
                סכום ששולם
              </th>
              <th scope="col" className={HEAD}>
                החזר צפוי
              </th>
              <th scope="col" className={`${HEAD} w-[170px]`}>
                סטטוס
              </th>
            </tr>
          </thead>
          <tbody role="rowgroup" className="block md:table-row-group">
            {children}
          </tbody>
          <tfoot role="rowgroup" className="block md:table-footer-group">
            <tr
              role="row"
              className="grid grid-cols-2 rounded-xl bg-muted/40 ring-1 ring-border md:table-row md:rounded-none md:border-t md:border-border/60 md:ring-0"
            >
              <td colSpan={3} className={`${CELL} col-span-2 py-2 md:py-4`}>
                <Link
                  href={addHref}
                  className="inline-flex min-h-11 items-center font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  + הוספת בקשה
                </Link>
              </td>
              <td className={`${CELL} md:py-4`}>
                <span className="block text-sm text-muted-foreground md:hidden">סכום ששולם</span>
                <Money agorot={totalPaidAgorot} className="font-bold" />
              </td>
              <td className={`${CELL} md:py-4`}>
                <span className="block text-sm text-muted-foreground md:hidden">החזר צפוי</span>
                {known === 0 ? (
                  <UnknownAmount reason="עוד לא ידוע" />
                ) : (
                  <>
                    <Money agorot={totalExpectedAgorot} className="font-bold text-brand-navy" />
                    {unknownExpected > 0 ? <UnknownAmount reason="ועוד לא ידוע" className="ms-2 text-sm" /> : null}
                  </>
                )}
              </td>
              <td className="hidden md:table-cell" />
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}
