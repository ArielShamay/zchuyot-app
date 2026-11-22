import { FileText, Plus, SearchX } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState, ListRow, Money, SectionList, UnknownAmount, formatMonth, formatDate, plurals, pluralize } from "@/components/shared";
import { PageHeader } from "@/components/shared/page-header";
import { ExpenseStatusChip } from "@/components/features/receipts/expense-status-chip";
import { NativeSelect } from "@/components/features/receipts/inputs";
import { EXPENSE_STATUS_LABELS, type ExpenseStatusValue } from "@/components/features/receipts/labels";
import { addMonths, firstOfMonth, monthKey, todayIso } from "@/lib/engines";
import { canWrite } from "@/lib/tenant";
import { getEntitlementById } from "@/server/dal/catalog";
import { listExpenses } from "@/server/dal/expenses";
import { listFamilyMembers } from "@/server/dal/profile";
import { listProviders } from "@/server/dal/providers";
import { requireSession } from "@/server/session";
import { monthBounds } from "@/components/features/receipts/labels";

export const metadata = { title: "קבלות" };
export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const { tenant } = await requireSession();
  const status = one(sp.status);
  const providerId = one(sp.provider);
  const memberId = one(sp.member);
  const month = /^\d{4}-\d{2}$/.test(one(sp.month)) ? one(sp.month) : "";
  const q = one(sp.q).trim();

  const bounds = month ? monthBounds(month) : null;
  const [expenses, providers, members] = await Promise.all([
    listExpenses(tenant, {
      status: status in EXPENSE_STATUS_LABELS ? (status as ExpenseStatusValue) : undefined,
      providerId: providerId || undefined,
      familyMemberId: memberId || undefined,
      from: bounds?.from,
      to: bounds?.to,
      limit: 1000,
    }),
    listProviders(tenant),
    listFamilyMembers(tenant, { includeInactive: true }),
  ]);
  const providerName = new Map(providers.map((p) => [p.id, p.name]));
  const memberName = new Map(members.map((m) => [m.id, m.name]));
  const entIds = [...new Set(expenses.map((e) => e.entitlementId))];
  const entNames = new Map((await Promise.all(entIds.map((id) => getEntitlementById(id)))).filter((e) => e !== null).map((e) => [e.id, e.nameHe]));

  const needle = q.toLowerCase();
  const rows = needle
    ? expenses.filter((e) =>
        [providerName.get(e.providerId), memberName.get(e.familyMemberId), entNames.get(e.entitlementId), e.receiptNumber, e.notes]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(needle),
      )
    : expenses;

  const byMonth = new Map<string, typeof rows>();
  for (const e of rows) byMonth.set(monthKey(e.serviceDate), [...(byMonth.get(monthKey(e.serviceDate)) ?? []), e]);

  const filtered = Boolean(status || providerId || memberId || month || q);
  const thisMonth = firstOfMonth(todayIso(new Date()));
  const monthOptions = Array.from({ length: 24 }, (_, i) => monthKey(addMonths(thisMonth, -i)));
  if (month && !monthOptions.includes(month)) monthOptions.push(month);

  return (
    <>
      <PageHeader
        title="קבלות"
        description="כל הקבלות שהוספת, לפי חודש, מוטב וסטטוס."
        actions={
          canWrite(tenant) ? (
            <Button asChild size="lg">
              <Link href="/receipts/new">
                <Plus aria-hidden="true" />
                הוספת קבלה
              </Link>
            </Button>
          ) : null
        }
      />

      <form method="get" role="search" aria-label="סינון וחיפוש קבלות" className="mb-8 grid grid-cols-1 gap-4 rounded-xl bg-card p-4 sm:p-5 ring-1 ring-border sm:grid-cols-2 lg:grid-cols-3">
        <div className="flex flex-col gap-1.5 sm:col-span-2 lg:col-span-3">
          <label htmlFor="f-q" className="text-base font-medium">
            חיפוש
          </label>
          <Input id="f-q" name="q" type="search" defaultValue={q} placeholder="ספק, בן משפחה, מספר קבלה…" autoComplete="off" />
        </div>
        <Filter id="f-status" name="status" label="סטטוס" value={status} all="כל הסטטוסים">
          {Object.entries(EXPENSE_STATUS_LABELS).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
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
        <Filter id="f-member" name="member" label="בן משפחה" value={memberId} all="כולם">
          {members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </Filter>
        <Filter id="f-month" name="month" label="חודש" value={month} all="כל החודשים">
          {monthOptions.map((m) => (
            <option key={m} value={m}>
              {formatMonth(m)}
            </option>
          ))}
        </Filter>
        <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-2">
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
            title="לא מצאנו קבלות שמתאימות"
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
            title="עוד לא הוספת קבלות"
            description="צילום קבלה לוקח כמה שניות, ואנחנו נחשב מה צפוי לחזור."
            action={
              canWrite(tenant) ? (
                <Button asChild size="lg">
                  <Link href="/receipts/new">הוספת הקבלה הראשונה</Link>
                </Button>
              ) : undefined
            }
          />
        )
      ) : (
        <div className="flex flex-col gap-6">
          <p className="text-base text-muted-foreground" role="status">
            {pluralize(rows.length, plurals.receipts)}
          </p>
          {[...byMonth.entries()].map(([m, list]) => {
            const paid = list.reduce((s, e) => s + e.amountPaidAgorot, 0);
            return (
              <SectionList key={m} title={formatMonth(m)} description={`${pluralize(list.length, plurals.receipts)} · שולם ${new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS", maximumFractionDigits: 0 }).format(paid / 100)}`}>
                {list.map((e) => (
                  <ListRow
                    key={e.id}
                    href={`/receipts/${e.id}`}
                    title={providerName.get(e.providerId) ?? "ספק"}
                    description={
                      <>
                        {memberName.get(e.familyMemberId) ?? ""} · {formatDate(e.serviceDate)}
                        <span className="block">{entNames.get(e.entitlementId) ?? ""}</span>
                      </>
                    }
                    trailing={
                      <span className="flex flex-col items-end gap-1 text-end">
                        <Money agorot={e.amountPaidAgorot} className="font-bold text-brand-navy" />
                        <span className="text-sm text-muted-foreground">
                          צפוי: {e.expectedRefundAgorot !== null ? <Money agorot={e.expectedRefundAgorot} /> : <UnknownAmount reason="עוד לא ידוע" className="inline-flex" />}
                        </span>
                        <ExpenseStatusChip status={e.status} />
                      </span>
                    }
                  />
                ))}
              </SectionList>
            );
          })}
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
