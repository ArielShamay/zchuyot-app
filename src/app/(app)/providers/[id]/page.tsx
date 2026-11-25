import { ArrowRight, ChevronDown, FileText, Mail, MapPin, Phone } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ClaimStatusBadge, formatDate, formatMonth, ListRow, Money, PageSection, SectionList, UnknownAmount } from "@/components/shared";
import { PageHeader } from "@/components/shared/page-header";
import { DocumentUploadButton } from "@/components/features/documents/document-upload";
import { loadReceiptFormData } from "@/components/features/receipts/data";
import { ExpenseStatusChip } from "@/components/features/receipts/expense-status-chip";
import { providerKindLabel } from "@/components/features/receipts/labels";
import { ApprovalsSection, type ApprovalView } from "@/components/features/providers/approvals-section";
import { LearnedRateCard } from "@/components/features/providers/learned-rate-card";
import { EditProviderButton, ToggleActiveButton } from "@/components/features/providers/provider-dialogs";
import { todayIso } from "@/lib/engines";
import { canWrite } from "@/lib/tenant";
import { listClaims } from "@/server/dal/claims";
import { listDocuments } from "@/server/dal/documents";
import { listExpenses } from "@/server/dal/expenses";
import { getApprovalUsage, getProvider, listApprovals } from "@/server/dal/providers";
import { getLearnedRateSuggestions } from "@/server/services/learned-rate";
import { requireSession } from "@/server/session";
import { loadRelatedTasks } from "@/server/services/task-items";
import { RelatedTasks } from "@/components/features/tasks/tasks-view";

export const metadata = { title: "פרטי ספק" };
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f-]{36}$/i;

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { tenant } = await requireSession();
  if (!UUID.test(id)) notFound();
  const provider = await getProvider(tenant, id);
  if (!provider) notFound();

  const [form, approvalRows, suggestions, expenses, claims, docs] = await Promise.all([
    loadReceiptFormData(tenant),
    listApprovals(tenant, { providerId: id }),
    getLearnedRateSuggestions(tenant),
    listExpenses(tenant, { providerId: id, limit: 30 }),
    listClaims(tenant, { providerId: id }),
    listDocuments(tenant, { entityType: "provider", entityId: id }),
  ]);
  const usages = await Promise.all(approvalRows.map((a) => getApprovalUsage(tenant, a.id)));
  const entName = new Map(form.entitlements.map((e) => [e.id, e.nameHe]));
  const memberName = new Map(form.members.map((m) => [m.id, m.name]));
  const approvals: ApprovalView[] = approvalRows.map((a, i) => ({
    id: a.id,
    entitlementId: a.entitlementId,
    entitlementName: entName.get(a.entitlementId) ?? "זכות",
    familyMemberId: a.familyMemberId,
    memberName: a.familyMemberId ? (memberName.get(a.familyMemberId) ?? null) : null,
    approvalNumber: a.approvalNumber,
    issuedAt: a.issuedAt,
    validUntil: a.validUntil,
    quotaUnits: a.quotaUnits,
    status: a.status,
    notes: a.notes,
    usedUnits: usages[i]?.usedUnits ?? 0,
  }));
  const suggestion = suggestions.find((s) => s.providerId === id)?.suggestion ?? null;
  const write = canWrite(tenant);
  const today = todayIso(new Date());
  const tasks = await loadRelatedTasks(tenant, "provider", provider.id);

  return (
    <>
      <PageHeader
        eyebrow={
          <Link href="/providers" className="inline-flex items-center gap-1 font-medium text-primary underline-offset-4 hover:underline">
            <ArrowRight className="size-4 ltr:rotate-180" aria-hidden="true" />
            כל הספקים
          </Link>
        }
        title={provider.name}
        description={[providerKindLabel(provider.kind), provider.subcategory, provider.isActive ? null : "מוסתר"].filter(Boolean).join(" · ")}
        actions={
          write ? (
            <>
              <EditProviderButton
                id={provider.id}
                entitlements={form.entitlements}
                values={{
                  name: provider.name,
                  kind: provider.kind,
                  subcategory: provider.subcategory ?? "",
                  entitlementId: provider.entitlementId,
                  businessNumber: provider.businessNumber ?? "",
                  pricePerUnitAgorot: provider.pricePerUnitAgorot,
                  chargesVat: provider.chargesVat,
                  phone: provider.phone ?? "",
                  email: provider.email ?? "",
                  address: provider.address ?? "",
                  notes: provider.notes ?? "",
                }}
              />
              <ToggleActiveButton id={provider.id} isActive={provider.isActive} name={provider.name} />
            </>
          ) : null
        }
      />

      <div className="mx-auto flex w-full max-w-3xl flex-col gap-2">
        <PageSection title="פרטים">
          <dl className="grid gap-x-6 gap-y-3 rounded-xl bg-card p-4 ring-1 ring-border sm:grid-cols-2">
            <Info label="סוג הזכות הרגיל" value={provider.entitlementId ? (entName.get(provider.entitlementId) ?? "—") : "לא נבחר"} />
            <Info label="מחיר רגיל ליחידה" value={provider.pricePerUnitAgorot !== null ? <Money agorot={provider.pricePerUnitAgorot} /> : "לא הוגדר"} />
            <Info label="גובה מע״מ" value={provider.chargesVat ? "כן" : "לא"} />
            <Info label="מספר עוסק / ח.פ." value={provider.businessNumber ?? "לא הוזן"} />
            {provider.phone ? <Info label="טלפון" icon={Phone} value={<a href={`tel:${provider.phone}`} dir="ltr" className="text-primary underline underline-offset-4">{provider.phone}</a>} /> : null}
            {provider.email ? <Info label="מייל" icon={Mail} value={<a href={`mailto:${provider.email}`} dir="ltr" className="text-primary underline underline-offset-4">{provider.email}</a>} /> : null}
            {provider.address ? <Info label="כתובת" icon={MapPin} value={provider.address} /> : null}
            {provider.notes ? <Info label="הערות" value={provider.notes} /> : null}
          </dl>
        </PageSection>

        <PageSection title="משימות" description="למשל: לדבר עם הספק על קבלה, לבקש חשבונית.">
          <RelatedTasks tasks={tasks} related={{ type: "provider", id: provider.id, label: provider.name }} today={today} canWrite={write} />
        </PageSection>

        <details className="group mb-8 rounded-xl bg-card ring-1 ring-border" data-testid="provider-advanced">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 px-4 text-lg font-bold text-brand-ink">
            מתקדם: התחייבויות ותעריף שנלמד
            <ChevronDown className="size-5 transition-transform group-open:rotate-180" aria-hidden="true" />
          </summary>
          <div className="flex flex-col gap-2 px-4 pb-2">
            <PageSection title="התחייבויות" id="approvals" description="אישורים שקיבלת מהאגף לטיפולים אצל הספק.">
          <ApprovalsSection
            providerId={provider.id}
            approvals={approvals}
            entitlements={form.entitlements}
            members={form.members}
            defaultEntitlementId={provider.entitlementId}
            canWrite={write}
            today={today}
          />
        </PageSection>

            <PageSection title="תעריף שנלמד" description="מה האגף החזיר בפועל ליחידה, לפי תשלומים קודמים.">
          <LearnedRateCard providerId={provider.id} suggestion={suggestion} currentAgorot={provider.learnedRateAgorot} canWrite={write} />
        </PageSection>

          </div>
        </details>

        <PageSection title="קבלות אחרונות">
          {expenses.length === 0 ? (
            <p className="rounded-xl bg-card p-4 text-base text-muted-foreground ring-1 ring-border">עוד אין קבלות מהספק הזה.</p>
          ) : (
            <SectionList>
              {expenses.slice(0, 10).map((e) => (
                <ListRow
                  key={e.id}
                  href={`/receipts/${e.id}`}
                  title={`${formatDate(e.serviceDate)} · ${memberName.get(e.familyMemberId) ?? ""}`}
                  description={entName.get(e.entitlementId)}
                  trailing={
                    <span className="flex flex-col items-end gap-1">
                      <Money agorot={e.amountPaidAgorot} className="font-bold text-brand-navy" />
                      <ExpenseStatusChip status={e.status} />
                    </span>
                  }
                />
              ))}
            </SectionList>
          )}
          {expenses.length > 0 ? (
            <Link href={`/receipts?provider=${provider.id}`} className="w-fit text-base font-medium text-primary underline underline-offset-4">
              כל הקבלות של הספק
            </Link>
          ) : null}
        </PageSection>

        <PageSection title="בקשות">
          {claims.length === 0 ? (
            <p className="rounded-xl bg-card p-4 text-base text-muted-foreground ring-1 ring-border">עוד לא הוגשו בקשות על הספק הזה.</p>
          ) : (
            <SectionList>
              {claims.map((c) => (
                <ListRow
                  key={c.id}
                  href={`/claims/${c.id}`}
                  title={c.periodLabel ? formatMonth(c.periodLabel) : "בקשה"}
                  description={
                    <>
                      ביקשת <Money agorot={c.requestedAgorot} /> · צפוי {c.expectedAgorot !== null ? <Money agorot={c.expectedAgorot} /> : <UnknownAmount reason="עוד לא ידוע" className="inline-flex" />}
                    </>
                  }
                  trailing={<ClaimStatusBadge status={c.status} />}
                />
              ))}
            </SectionList>
          )}
        </PageSection>

        <PageSection title="מסמכים של הספק" action={write ? <DocumentUploadButton entity={{ type: "provider", id: provider.id }} variant="outline" size="default" label="צירוף מסמך" /> : undefined}>
          {docs.length === 0 ? (
            <p className="rounded-xl bg-card p-4 text-base text-muted-foreground ring-1 ring-border">אין מסמכים מקושרים לספק.</p>
          ) : (
            <SectionList>
              {docs.map((d) => (
                <ListRow key={d.id} icon={FileText} title={d.originalName ?? "מסמך"} description={formatDate(d.createdAt)}/>
              ))}
            </SectionList>
          )}
        </PageSection>
      </div>
    </>
  );
}

function Info({ label, value, icon: Icon }: { label: string; value: React.ReactNode; icon?: typeof Phone }) {
  return (
    <div className="flex flex-col">
      <dt className="flex items-center gap-1.5 text-sm text-muted-foreground">
        {Icon ? <Icon className="size-4" aria-hidden="true" /> : null}
        {label}
      </dt>
      <dd className="text-base font-medium">{value}</dd>
    </div>
  );
}
