import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { PageSection } from "@/components/shared/layout";
import { SourceCitation } from "@/components/shared/source-citation";
import { formatDate, formatMoney } from "@/components/shared/format";
import { Badge } from "@/components/ui/badge";
import { EntitlementEditor } from "@/components/features/admin/entitlement-editor";
import { AddRateForm, CloseRateButton } from "@/components/features/admin/rate-forms";
import { ReviewControls } from "@/components/features/admin/review-controls";
import { AREA_HE, PAYMENT_MODEL_HE, STATUS_HE, UNIT_HE, VAT_HE, he } from "@/components/features/admin/labels";
import { OfficialOnlyBanner } from "@/components/features/admin/ui";
import { getAdminEntitlement } from "@/server/admin/catalog-admin";
import { listOfficialSourceChoices } from "@/server/admin/sources";
import { getUserLabels } from "@/server/admin/users";
import { requireAdmin } from "@/server/session";

export const metadata = { title: "עריכת זכות" };
export const dynamic = "force-dynamic";

const ACTION_HE: Record<string, string> = {
  "entitlement.update": "עריכת פרטים",
  "entitlement.verify": "סימון כמאומת",
  "entitlement.unverify": "ביטול אימות",
  "entitlement.status": "שינוי סטטוס",
  "rate.add": "הוספת גרסת תעריף",
  "rate.close": "סגירת גרסת תעריף",
};

const RATE_HEADERS = ["תעריף", "סכום", "יחידה", "מע״מ", "מתאריך", "עד תאריך", "נוצר על ידי", ""];

function rateAmount(amountAgorot: number | null, unit: string) {
  if (amountAgorot === null) return "לא פורסם באתר הרשמי";
  if (unit === "percent") {
    const p = amountAgorot / 100;
    return `${Number.isInteger(p) ? p : p.toFixed(2)}%`;
  }
  return formatMoney(amountAgorot);
}

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const s = await requireAdmin();
  const actor = { userId: s.user.id, platformRole: s.user.role as string };
  const { code } = await params;
  const data = await getAdminEntitlement(actor, code);
  if (!data) notFound();
  const { entitlement: e, rates, citations, verification, history } = data;
  const [sources, names] = await Promise.all([
    listOfficialSourceChoices(actor),
    getUserLabels(actor, [...history.map((h) => h.actorUserId), ...(verification?.verifiedBy ? [verification.verifiedBy] : []), ...rates.filter((r) => r.createdBy.startsWith("admin:")).map((r) => r.createdBy.slice(6))]),
  ]);
  const who = (id: string) => names[id] ?? "משתמש לא ידוע";
  const ratesSorted = [...rates].sort((a, b) => a.labelHe.localeCompare(b.labelHe, "he") || (b.validFrom ?? "").localeCompare(a.validFrom ?? ""));

  return (
    <>
      <PageHeader
        eyebrow={
          <Link href="/admin/catalog" className="underline underline-offset-4">
            חזרה לקטלוג
          </Link>
        }
        title={e.nameHe}
        description={`${he(AREA_HE, e.area)} · ${he(PAYMENT_MODEL_HE, e.paymentModel)}`}
      />
      <OfficialOnlyBanner />

      <div className="mb-6 flex flex-wrap items-center gap-2" data-testid="entitlement-state">
        <Badge variant={e.status === "published" ? "default" : "secondary"}>{he(STATUS_HE, e.status)}</Badge>
        {e.verified ? (
          <Badge variant="outline">מאומת{verification?.verifiedBy ? ` על ידי ${who(verification.verifiedBy)}` : ""}{verification?.at ? ` ב-${formatDate(verification.at)}` : ""}</Badge>
        ) : (
          <Badge className="bg-attention-soft text-attention">לא מאומת</Badge>
        )}
        <bdi className="text-sm text-muted-foreground">{e.code}</bdi>
      </div>
      <div className="mb-8">
        <ReviewControls code={e.code} verified={e.verified} status={e.status} canVerify={citations.length > 0} />
        {citations.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">אי אפשר לאמת זכות בלי ציטוט רשמי.</p> : null}
      </div>

      <PageSection title="פרטי הזכות" description="כל שינוי מאפס את סימון האימות.">
        <EntitlementEditor
          code={e.code}
          initial={{
            nameHe: e.nameHe,
            summaryHe: e.summaryHe,
            eligibilityHe: e.eligibilityHe,
            eligibilityRules: (e.eligibilityRules ?? {}) as Record<string, unknown>,
            requiredDocumentsHe: e.requiredDocumentsHe,
            howToApplyHe: e.howToApplyHe,
            submissionChannel: e.submissionChannel,
            deadlineHe: e.deadlineHe,
            deadlineRule: e.deadlineRule,
            paysInMonth: e.paysInMonth,
            payslipCode: e.payslipCode,
            priorApprovalRequired: e.priorApprovalRequired,
            notesHe: e.notesHe,
          }}
        />
      </PageSection>

      <PageSection title="תעריפים" description="כל גרסה עם תאריכי התחלה וסיום והציטוט הרשמי שלה.">
        {ratesSorted.length === 0 ? (
          <p className="text-base text-muted-foreground">אין תעריפים לזכות הזו.</p>
        ) : (
          <div tabIndex={0} role="region" aria-label="טבלה, אפשר לגלול הצידה" className="relative overflow-x-auto rounded-xl bg-card ring-1 ring-foreground/10">
            <table className="w-full min-w-[48rem] text-start text-base">
              <caption className="sr-only">גרסאות תעריף</caption>
              <thead className="border-b text-sm text-muted-foreground">
                <tr>
                  {RATE_HEADERS.map((h, i) => (
                    <th key={i} scope="col" className="p-3 text-start font-medium">
                      {h || <span className="sr-only">פעולות</span>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {ratesSorted.map((r) => (
                  <tr key={r.id} className="border-b align-top last:border-0">
                    <td className="p-3">
                      {r.labelHe}
                      {r.subcategory ? <div className="text-sm text-muted-foreground">{r.subcategory}</div> : null}
                    </td>
                    <td className="p-3">{rateAmount(r.amountAgorot, r.unit)}</td>
                    <td className="p-3">{he(UNIT_HE, r.unit)}</td>
                    <td className="p-3">{he(VAT_HE, r.vat)}</td>
                    <td className="p-3">{r.validFrom ? formatDate(r.validFrom) : "לא צוין"}</td>
                    <td className="p-3">{r.validTo ? formatDate(r.validTo) : "פתוח"}</td>
                    <td className="p-3 text-sm text-muted-foreground">{r.createdBy.startsWith("admin:") ? who(r.createdBy.slice(6)) : "ייבוא"}</td>
                    <td className="p-3">{r.validTo ? null : <CloseRateButton code={e.code} rateId={r.id} minDate={r.validFrom} />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <AddRateForm code={e.code} sources={sources} labels={[...new Set(rates.map((r) => r.labelHe))]} />
      </PageSection>

      <PageSection title="ציטוטים רשמיים">
        {citations.length === 0 ? (
          <p className="text-base text-muted-foreground">אין ציטוטים לזכות הזו.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {citations.map((c) => (
              <li key={c.citationId} className="rounded-xl bg-card p-3 ring-1 ring-foreground/10">
                <SourceCitation url={c.url} fetchedAt={c.fetchedAt ?? new Date()} quote={c.quoteHe} title={c.title ?? undefined} />
              </li>
            ))}
          </ul>
        )}
      </PageSection>

      <PageSection title="יומן שינויים" description="30 הפעולות האחרונות בזכות הזו.">
        {history.length === 0 ? (
          <p className="text-base text-muted-foreground">עוד לא נעשו שינויים ידניים.</p>
        ) : (
          <ul className="flex flex-col gap-2 text-base">
            {history.map((h, i) => (
              <li key={i} className="rounded-lg bg-card p-3 ring-1 ring-foreground/10">
                {ACTION_HE[h.action] ?? h.action} · {who(h.actorUserId)} · {formatDate(h.at)}
              </li>
            ))}
          </ul>
        )}
      </PageSection>
    </>
  );
}
