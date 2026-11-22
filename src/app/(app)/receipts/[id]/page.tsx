import { ArrowRight, Download, ExternalLink, FileText } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { ClaimStatusBadge, formatDate, formatMonth, Money, PageSection, UnknownAmount, formatSessions, formatFileSize } from "@/components/shared";
import { PageHeader } from "@/components/shared/page-header";
import { loadReceiptFormData } from "@/components/features/receipts/data";
import { ExpenseStatusChip } from "@/components/features/receipts/expense-status-chip";
import { providerKindLabel, relationLabel } from "@/components/features/receipts/labels";
import { ReceiptActions } from "@/components/features/receipts/receipt-actions";
import type { ReceiptDraft } from "@/components/features/receipts/types";
import { todayIso } from "@/lib/engines";
import { canWrite } from "@/lib/tenant";
import { getEntitlementById } from "@/server/dal/catalog";
import { getClaim, listClaims } from "@/server/dal/claims";
import { listDocuments } from "@/server/dal/documents";
import { getExpense } from "@/server/dal/expenses";
import { getFamilyMember } from "@/server/dal/profile";
import { getProvider } from "@/server/dal/providers";
import { requireSession } from "@/server/session";

export const metadata = { title: "פרטי קבלה" };
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f-]{36}$/i;

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { tenant } = await requireSession();
  if (!UUID.test(id)) notFound();
  const expense = await getExpense(tenant, id);
  if (!expense) notFound();

  const [provider, member, entitlement, docs, form] = await Promise.all([
    getProvider(tenant, expense.providerId),
    getFamilyMember(tenant, expense.familyMemberId),
    getEntitlementById(expense.entitlementId),
    listDocuments(tenant, { entityType: "expense", entityId: id }),
    loadReceiptFormData(tenant, { providerId: expense.providerId, memberId: expense.familyMemberId, entitlementId: expense.entitlementId }),
  ]);

  // The claim this receipt belongs to (no direct DAL lookup exists, so scan the provider's claims).
  let claim: { id: string; status: Parameters<typeof ClaimStatusBadge>[0]["status"]; periodLabel: string | null } | null = null;
  if (expense.status === "in_claim") {
    const candidates = await listClaims(tenant, { providerId: expense.providerId });
    const details = await Promise.all(candidates.filter((c) => c.expenseCount > 0).map((c) => getClaim(tenant, c.id)));
    const found = details.find((d) => d?.expenses.some((e) => e.id === id));
    if (found) claim = { id: found.claim.id, status: found.claim.status, periodLabel: found.claim.periodLabel };
  }

  const doc = docs[0] ?? null;
  const initial: ReceiptDraft = {
    providerId: expense.providerId,
    memberId: expense.familyMemberId,
    entitlementId: expense.entitlementId,
    serviceDate: expense.serviceDate,
    periodMonth: expense.periodFrom ? expense.periodFrom.slice(0, 7) : "",
    units: expense.units,
    sessionDates: expense.sessionDates,
    amountAgorot: expense.amountPaidAgorot,
    vatIncluded: expense.vatIncluded,
    receiptNumber: expense.receiptNumber ?? "",
    notes: expense.notes ?? "",
  };
  const unit = form.entitlements.find((e) => e.id === expense.entitlementId)?.unit ?? "single";

  return (
    <>
      <PageHeader
        eyebrow={
          <Link href="/receipts" className="inline-flex items-center gap-1 font-medium text-primary underline-offset-4 hover:underline">
            <ArrowRight className="size-4 ltr:rotate-180" aria-hidden="true" />
            כל הקבלות
          </Link>
        }
        title={provider?.name ?? "קבלה"}
        description={`${member?.name ?? ""} · ${formatDate(expense.serviceDate)}`}
        actions={<ExpenseStatusChip status={expense.status} />}
      />

      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
        <section aria-label="סכומים" className="grid gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10 sm:grid-cols-2">
          <div>
            <p className="text-sm text-muted-foreground">שילמת</p>
            <p className="text-2xl font-bold">
              <Money agorot={expense.amountPaidAgorot} />
            </p>
            <p className="text-sm text-muted-foreground">{expense.vatIncluded ? "כולל מע״מ" : "לא כולל מע״מ"}</p>
          </div>
          <div>
            <p className="text-sm text-muted-foreground">צפוי לחזור</p>
            <p className="text-2xl font-bold">{expense.expectedRefundAgorot !== null ? <Money agorot={expense.expectedRefundAgorot} /> : <UnknownAmount className="text-base font-normal" />}</p>
          </div>
          {expense.expectedExplanationHe ? <p className="text-base text-muted-foreground sm:col-span-2">{expense.expectedExplanationHe}</p> : null}
        </section>

        <PageSection title="פרטים" className="mb-0">
          <dl className="grid gap-x-6 gap-y-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10 sm:grid-cols-2">
            <Detail label="ספק" value={provider ? `${provider.name} · ${providerKindLabel(provider.kind)}` : "—"} href={provider ? `/providers/${provider.id}` : undefined} />
            <Detail label="עבור" value={member ? `${member.name}${relationLabel(member.relation) ? ` · ${relationLabel(member.relation)}` : ""}` : "—"} />
            <Detail label="סוג הזכות" value={entitlement?.nameHe ?? "—"} />
            <Detail label="תאריך" value={formatDate(expense.serviceDate)} />
            {expense.periodFrom ? <Detail label="תקופה" value={formatMonth(expense.periodFrom)} /> : null}
            {unit === "session" ? <Detail label="מפגשים" value={formatSessions(expense.units)} /> : unit !== "single" ? <Detail label="כמות" value={String(expense.units)} /> : null}
            {expense.sessionDates.length > 0 ? <Detail label="תאריכי המפגשים" value={expense.sessionDates.map((d) => formatDate(d)).join(" · ")} /> : null}
            {expense.receiptNumber ? <Detail label="מספר קבלה" value={expense.receiptNumber} /> : null}
            {expense.notes ? <Detail label="הערות" value={expense.notes} /> : null}
          </dl>
        </PageSection>

        <PageSection title="בקשה להחזר" className="mb-0">
          <div className="flex flex-col gap-2 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
            {claim ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <ClaimStatusBadge status={claim.status} />
                  {claim.periodLabel ? <span className="text-base text-muted-foreground">{formatMonth(claim.periodLabel)}</span> : null}
                </div>
                <Button asChild variant="outline" className="w-fit">
                  <Link href={`/claims/${claim.id}`}>לפתיחת הבקשה</Link>
                </Button>
              </>
            ) : (
              <p className="text-base">
                {expense.status === "pending_submission"
                  ? `הקבלה מחכה בסל ההגשה של ${formatMonth(expense.serviceDate.slice(0, 7))}.`
                  : expense.status === "in_claim"
                    ? "הקבלה שייכת לבקשה, ואנחנו לא מצליחים להציג אותה כרגע."
                    : "הקבלה לא מיועדת להגשה."}{" "}
                {expense.status === "pending_submission" ? (
                  <Link href="/submissions" className="font-medium text-primary underline underline-offset-4">
                    לסל ההגשה
                  </Link>
                ) : null}
              </p>
            )}
          </div>
        </PageSection>

        <PageSection title="הקובץ" className="mb-0">
          {doc ? (
            <div className="flex flex-col gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
              {doc.mime.startsWith("image/") ? (
                // eslint-disable-next-line @next/next/no-img-element -- authenticated same-origin file route
                <img src={`/api/files/${doc.id}`} alt="הקבלה שהועלתה" className="max-h-[32rem] w-full rounded-lg bg-muted object-contain" />
              ) : (
                <div className="flex items-center gap-3 text-base">
                  <span className="flex size-14 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                    <FileText className="size-7" aria-hidden="true" />
                  </span>
                  <span>קובץ PDF{doc.originalName ? `: ${doc.originalName}` : ""}</span>
                </div>
              )}
              <p className="text-sm text-muted-foreground">
                {doc.originalName ?? "קבלה"} · {formatFileSize(doc.size)}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button asChild variant="outline">
                  <a href={`/api/files/${doc.id}`} target="_blank" rel="noreferrer">
                    <ExternalLink aria-hidden="true" />
                    פתיחה בלשונית חדשה
                  </a>
                </Button>
                <Button asChild variant="outline">
                  <a href={`/api/files/${doc.id}?download=1`}>
                    <Download aria-hidden="true" />
                    הורדה
                  </a>
                </Button>
              </div>
            </div>
          ) : (
            <p className="rounded-xl bg-card p-4 text-base text-muted-foreground ring-1 ring-foreground/10">לקבלה הזו אין קובץ מצורף. הוזנה ידנית.</p>
          )}
        </PageSection>

        <ReceiptActions
          expenseId={expense.id}
          initial={initial}
          data={form}
          today={todayIso(new Date())}
          canWrite={canWrite(tenant)}
          inClaim={expense.status === "in_claim"}
        />
      </div>
    </>
  );
}

function Detail({ label, value, href }: { label: string; value: string; href?: string }) {
  return (
    <div className="flex flex-col">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-base font-medium">
        {href ? (
          <Link href={href} className="text-primary underline underline-offset-4">
            {value}
          </Link>
        ) : (
          value
        )}
      </dd>
    </div>
  );
}
