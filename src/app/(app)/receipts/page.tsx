import { FileText, Plus, SearchX } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState, Money, claimStatusMeta, formatDate, formatDateTime, formatMonth, plurals, pluralize } from "@/components/shared";
import { PageHeader } from "@/components/shared/page-header";
import { ReceiptStatusPicker } from "@/components/features/claims/status-pickers";
import { NativeSelect } from "@/components/features/receipts/inputs";
import { EXPENSE_STATUS_LABELS } from "@/components/features/receipts/labels";
import { monthBounds } from "@/components/features/receipts/labels";
import type { ClaimStatus } from "@/lib/domain-types";
import { addMonths, firstOfMonth, monthKey, todayIso } from "@/lib/engines";
import { canWrite } from "@/lib/tenant";
import { getEntitlementById } from "@/server/dal/catalog";
import { getExpenseClaimInfo, listExpenses } from "@/server/dal/expenses";
import { listFamilyMembers } from "@/server/dal/profile";
import { listProviders } from "@/server/dal/providers";
import { requireSession } from "@/server/session";

export const metadata = { title: "מה עשיתי" };
export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/** Combined status filter: the receipt's own status when it is not in a claim, otherwise the claim's. */
const STATUS_FILTER: { value: string; label: string }[] = [
  { value: "pending_submission", label: EXPENSE_STATUS_LABELS.pending_submission },
  { value: "not_for_submission", label: EXPENSE_STATUS_LABELS.not_for_submission },
  ...(["submitted", "in_review", "needs_completion", "approved", "partially_paid", "paid", "rejected", "appealed", "closed"] as ClaimStatus[]).map((s) => ({
    value: s,
    label: claimStatusMeta[s].label,
  })),
];

const CELL = "block px-4 py-1 text-start md:table-cell md:px-3 md:py-3 md:align-middle";
const MOBILE_LABEL = "text-sm text-muted-foreground md:hidden";

export default async function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const { tenant } = await requireSession();
  const write = canWrite(tenant);
  const status = one(sp.status);
  const providerId = one(sp.provider);
  const memberId = one(sp.member);
  const month = /^\d{4}-\d{2}$/.test(one(sp.month)) ? one(sp.month) : "";
  const sort = one(sp.sort) === "service" ? "service" : "created";
  const q = one(sp.q).trim();

  const bounds = month ? monthBounds(month) : null;
  const [expenses, providers, members] = await Promise.all([
    listExpenses(tenant, {
      providerId: providerId || undefined,
      familyMemberId: memberId || undefined,
      from: bounds?.from,
      to: bounds?.to,
      sort,
      limit: 1000,
    }),
    listProviders(tenant),
    listFamilyMembers(tenant, { includeInactive: true }),
  ]);
  const claimInfo = await getExpenseClaimInfo(
    tenant,
    expenses.map((e) => e.id),
  );
  const providerName = new Map(providers.map((p) => [p.id, p.name]));
  const memberName = new Map(members.map((m) => [m.id, m.name]));
  const entIds = [...new Set(expenses.map((e) => e.entitlementId))];
  const entNames = new Map((await Promise.all(entIds.map((id) => getEntitlementById(id)))).filter((e) => e !== null).map((e) => [e.id, e.nameHe]));

  const combined = (e: (typeof expenses)[number]) => claimInfo.get(e.id)?.status ?? (e.status === "not_for_submission" ? "not_for_submission" : "pending_submission");
  const needle = q.toLowerCase();
  const rows = expenses.filter(
    (e) =>
      (!status || combined(e) === status) &&
      (!needle ||
        [`#${e.serial}`, providerName.get(e.providerId), memberName.get(e.familyMemberId), entNames.get(e.entitlementId), e.receiptNumber, e.notes]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(needle)),
  );

  const filtered = Boolean(status || providerId || memberId || month || q);
  const thisMonth = firstOfMonth(todayIso(new Date()));
  const monthOptions = Array.from({ length: 24 }, (_, i) => monthKey(addMonths(thisMonth, -i)));
  if (month && !monthOptions.includes(month)) monthOptions.push(month);
  const total = rows.reduce((s, e) => s + e.amountPaidAgorot, 0);

  return (
    <>
      <PageHeader
        title="מה עשיתי"
        description="כל מה שרשמת, לפי הסדר: מתי, על מה, עבור מי וכמה. לחיצה על הסטטוס משנה אותו."
        actions={
          write ? (
            <Button asChild size="lg">
              <Link href="/receipts/new">
                <Plus aria-hidden="true" />
                הוספה
              </Link>
            </Button>
          ) : null
        }
      />

      <form method="get" role="search" aria-label="סינון וחיפוש" className="mb-8 grid grid-cols-1 gap-4 rounded-xl bg-card p-4 sm:p-5 ring-1 ring-border sm:grid-cols-2 lg:grid-cols-3">
        <div className="flex flex-col gap-1.5 sm:col-span-2 lg:col-span-3">
          <label htmlFor="f-q" className="text-base font-medium">
            חיפוש
          </label>
          <Input id="f-q" name="q" type="search" defaultValue={q} placeholder="מספר, ספק, בן משפחה, מספר קבלה…" autoComplete="off" />
        </div>
        <Filter id="f-status" name="status" label="סטטוס" value={status} all="כל הסטטוסים">
          {STATUS_FILTER.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Filter>
        <Filter id="f-provider" name="provider" label="ספק" value={providerId} all="כל הספקים">
          {providers.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Filter>
        <Filter id="f-member" name="member" label="עבור מי" value={memberId} all="כולם">
          {members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </Filter>
        <Filter id="f-month" name="month" label="חודש הקבלה" value={month} all="כל החודשים">
          {monthOptions.map((m) => (
            <option key={m} value={m}>
              {formatMonth(m)}
            </option>
          ))}
        </Filter>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="f-sort" className="text-base font-medium">
            סדר
          </label>
          <NativeSelect id="f-sort" name="sort" defaultValue={sort}>
            <option value="created">נרשם לאחרונה</option>
            <option value="service">לפי תאריך הקבלה</option>
          </NativeSelect>
        </div>
        <div className="flex items-end gap-2">
          <Button type="submit" size="lg" className="flex-1 sm:flex-none">
            הצגה
          </Button>
          {filtered ? (
            <Button asChild variant="ghost" size="lg">
              <Link href="/receipts">ניקוי הסינון</Link>
            </Button>
          ) : null}
        </div>
      </form>

      {rows.length === 0 ? (
        filtered ? (
          <EmptyState
            icon={SearchX}
            title="לא מצאנו רשומות שמתאימות"
            description="אפשר לשנות את הסינון או לנקות אותו."
            action={
              <Button asChild variant="outline" size="lg">
                <Link href="/receipts">ניקוי הסינון</Link>
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={FileText}
            title="עוד לא רשמת כלום"
            description="רושמים בקשה להחזר בכמה שניות: על מה, עבור מי, ספק, תאריך וסכום."
            action={
              write ? (
                <Button asChild size="lg">
                  <Link href="/receipts/new">רישום ראשון</Link>
                </Button>
              ) : undefined
            }
          />
        )
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-base text-muted-foreground" role="status">
            {pluralize(rows.length, plurals.receipts)} · סך הכל <Money agorot={total} className="font-semibold text-foreground" />
          </p>
          <div className="md:overflow-x-auto md:rounded-[10px] md:border md:border-border">
            <table className="block w-full md:table md:min-w-[900px] md:border-collapse" data-testid="activity-table">
              <caption className="sr-only">מה עשיתי: כל הרשומות</caption>
              <thead className="hidden md:table-header-group">
                <tr className="bg-muted text-start text-sm font-semibold text-muted-foreground">
                  <th scope="col" className="px-3 py-3 text-start w-14">#</th>
                  <th scope="col" className="px-3 py-3 text-start">נרשם</th>
                  <th scope="col" className="px-3 py-3 text-start">על מה</th>
                  <th scope="col" className="px-3 py-3 text-start">עבור מי</th>
                  <th scope="col" className="px-3 py-3 text-start">ספק</th>
                  <th scope="col" className="px-3 py-3 text-start">תאריך הקבלה</th>
                  <th scope="col" className="px-3 py-3 text-start">סכום</th>
                  <th scope="col" className="px-3 py-3 text-start w-[190px]">סטטוס</th>
                </tr>
              </thead>
              <tbody className="block md:table-row-group">
                {rows.map((e) => {
                  const info = claimInfo.get(e.id);
                  return (
                    <tr
                      key={e.id}
                      data-slot="activity-row"
                      className="relative mb-3 block rounded-xl bg-card py-2 ring-1 ring-border transition-colors focus-within:bg-muted/60 hover:bg-muted/60 md:mb-0 md:table-row md:rounded-none md:py-0 md:ring-0 md:[&:not(:first-child)]:border-t md:[&:not(:first-child)]:border-border/60"
                    >
                      <td className={`${CELL} md:w-14`}>
                        <span className="text-sm font-semibold text-muted-foreground tabular-nums" data-testid="receipt-serial">
                          #{e.serial}
                        </span>
                      </td>
                      <td className={CELL}>
                        <span className={MOBILE_LABEL}>נרשם: </span>
                        <span className="tabular-nums text-sm">{formatDateTime(e.createdAt)}</span>
                      </td>
                      <th scope="row" className={`${CELL} font-normal`}>
                        <Link
                          href={`/receipts/${e.id}`}
                          className="text-base font-semibold text-foreground outline-none after:absolute after:inset-0 focus-visible:after:outline-3 focus-visible:after:-outline-offset-3 focus-visible:after:outline-ring"
                        >
                          {entNames.get(e.entitlementId) ?? "החזר"}
                        </Link>
                      </th>
                      <td className={CELL}>
                        <span className={MOBILE_LABEL}>עבור: </span>
                        {memberName.get(e.familyMemberId) ?? ""}
                      </td>
                      <td className={CELL}>
                        <span className={MOBILE_LABEL}>ספק: </span>
                        {providerName.get(e.providerId) ?? ""}
                      </td>
                      <td className={CELL}>
                        <span className={MOBILE_LABEL}>תאריך הקבלה: </span>
                        <span className="tabular-nums">{formatDate(e.serviceDate)}</span>
                      </td>
                      <td className={CELL}>
                        <span className={MOBILE_LABEL}>סכום: </span>
                        <Money agorot={e.amountPaidAgorot} className="font-bold text-brand-navy" />
                      </td>
                      <td className={`${CELL} pb-2 md:pb-3`}>
                        <ReceiptStatusPicker
                          expenseId={e.id}
                          expenseStatus={e.status}
                          claimStatus={info?.status ?? null}
                          claimReceiptCount={info?.receiptCount}
                          receivedAgorot={info?.receivedAgorot}
                          canWrite={write}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}

function Filter({ id, name, label, value, all, children }: { id: string; name: string; label: string; value: string; all: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-base font-medium">
        {label}
      </label>
      <NativeSelect id={id} name={name} defaultValue={value}>
        <option value="">{all}</option>
        {children}
      </NativeSelect>
    </div>
  );
}
