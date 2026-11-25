import { ClipboardList } from "lucide-react";
import Link from "next/link";
import { EmptyState, claimStatusLabel } from "@/components/shared";
import {
  filterSummaryHe,
  matchesClaimFilters,
  parseClaimFilters,
} from "@/components/features/claims/filters";
import { ClaimListRow } from "@/components/features/claims/claim-list-row";
import { ClaimsGroup } from "@/components/features/claims/claims-group";
import { ClaimsShell } from "@/components/features/claims/claims-shell";
import {
  CLAIM_SECTION_COLOR,
  CLAIM_SECTIONS,
  sectionOf,
} from "@/components/features/claims/labels";
import { NativeSelect } from "@/components/features/claims/native-select";
import { Button } from "@/components/ui/button";
import { listClaims, listProviders } from "@/server/dal";
import { requireSession } from "@/server/session";
import { canWrite } from "@/lib/tenant";

export const metadata = { title: "בקשות" };
export const dynamic = "force-dynamic";

type SearchParams = Promise<{
  provider?: string;
  year?: string;
  status?: string;
  gap?: string;
}>;

const UUID = /^[0-9a-f-]{36}$/i;

function yearOf(c: { periodLabel: string | null; createdAt: Date }): number {
  const m = c.periodLabel?.match(/^(\d{4})/);
  return m ? Number(m[1]) : c.createdAt.getFullYear();
}

export default async function ClaimsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const sp = await searchParams;
  const { tenant } = await requireSession();
  const providerId =
    sp.provider && UUID.test(sp.provider) ? sp.provider : undefined;
  const year = sp.year && /^\d{4}$/.test(sp.year) ? Number(sp.year) : undefined;

  const deep = parseClaimFilters(sp);
  const [all, providers] = await Promise.all([
    listClaims(tenant, { limit: 500 }),
    listProviders(tenant),
  ]);
  const years = [...new Set(all.map(yearOf))].sort((a, b) => b - a);
  const claims = all.filter(
    (c) =>
      (!providerId || c.providerId === providerId) &&
      (!year || yearOf(c) === year) &&
      matchesClaimFilters(c, deep),
  );
  const deepActive = filterSummaryHe(deep, claimStatusLabel);
  const filtered = Boolean(providerId || year || deepActive.length > 0);
  const now = new Date();
  const write = canWrite(tenant);

  const filterForm =
    all.length > 0 ? (
      <form
        method="get"
        className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
        aria-label="סינון בקשות"
      >
        {sp.gap === "unexplained" ? (
          <input type="hidden" name="gap" value="unexplained" />
        ) : null}
        {sp.status ? (
          <input type="hidden" name="status" value={sp.status} />
        ) : null}
        <label className="flex flex-col gap-1.5 text-base font-medium">
          ספק
          <NativeSelect name="provider" defaultValue={providerId ?? ""}>
            <option value="">כל הספקים</option>
            {providers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </NativeSelect>
        </label>
        <label className="flex flex-col gap-1.5 text-base font-medium">
          שנה
          <NativeSelect name="year" defaultValue={year ? String(year) : ""}>
            <option value="">כל השנים</option>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </NativeSelect>
        </label>
        <div className="flex gap-2">
          <Button type="submit" variant="secondary">
            סינון
          </Button>
          {filtered ? (
            <Button asChild variant="ghost">
              <Link href="/claims">ניקוי</Link>
            </Button>
          ) : null}
        </div>
      </form>
    ) : null;

  return (
    <ClaimsShell filterForm={filterForm} newClaimHref="/receipts/new">
      {deepActive.length > 0 ? (
        <p
          className="mb-4 text-base text-muted-foreground"
          data-testid="claims-active-filter"
        >
          מוצגות רק: {deepActive.join(" · ")}.{" "}
          <Link
            href="/claims"
            className="inline-flex min-h-12 items-center font-medium text-primary underline underline-offset-4"
          >
            הצגת הכול
          </Link>
        </p>
      ) : null}

      {claims.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title={filtered ? "אין בקשות שמתאימות לסינון" : "עוד אין בקשות"}
          description={
            filtered
              ? "אפשר לנקות את הסינון ולראות הכול."
              : "בקשה נוצרת כשמסמנים שהגשת: בטופס ההוספה, ב״מחכה להגשה״ או בלחיצה על הסטטוס."
          }
          action={
            filtered ? (
              <Button asChild variant="outline">
                <Link href="/claims">ניקוי סינון</Link>
              </Button>
            ) : (
              <Button asChild size="lg">
                <Link href="/receipts/new">הוספת קבלה</Link>
              </Button>
            )
          }
        />
      ) : (
        <div className="flex flex-col gap-8">
          {CLAIM_SECTIONS.map((section) => {
            const rows = claims.filter((c) => sectionOf(c.status) === section);
            if (rows.length === 0) return null;
            const known = rows.filter((c) => c.expectedAgorot !== null);
            return (
              <ClaimsGroup
                key={section}
                section={section}
                count={rows.length}
                totalPaidAgorot={rows.reduce(
                  (t, c) => t + c.requestedAgorot,
                  0,
                )}
                totalExpectedAgorot={known.reduce(
                  (t, c) => t + (c.expectedAgorot ?? 0),
                  0,
                )}
                unknownExpected={rows.length - known.length}
                addHref="/receipts/new"
              >
                {rows.map((c) => (
                  <ClaimListRow
                    key={c.id}
                    now={now}
                    color={CLAIM_SECTION_COLOR[section].bar}
                    canWrite={write}
                    claim={{
                      id: c.id,
                      providerName: c.providerName,
                      periodLabel: c.periodLabel,
                      status: c.status,
                      requestedAgorot: c.requestedAgorot,
                      expectedAgorot: c.expectedAgorot,
                      receivedAgorot: c.receivedAgorot,
                      expenseCount: c.expenseCount,
                      submittedAt: c.submittedAt,
                    }}
                  />
                ))}
              </ClaimsGroup>
            );
          })}
        </div>
      )}
    </ClaimsShell>
  );
}
