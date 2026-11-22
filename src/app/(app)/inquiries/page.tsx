import { MessageSquareText, Plus } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/shared";
import { todayIso } from "@/lib/engines";
import { periodText, isoOf, type InquiryChannelValue } from "@/components/features/claims/labels";
import { InquiryFormDialog } from "@/components/features/inquiries/inquiry-form";
import { InquiryList, type InquiryListItem } from "@/components/features/inquiries/inquiry-list";
import { Button } from "@/components/ui/button";
import { listClaims, listInquiries } from "@/server/dal";
import { requireSession } from "@/server/session";

export const metadata = { title: "בירורים" };
export const dynamic = "force-dynamic";

export default async function InquiriesPage() {
  const { tenant } = await requireSession();
  const [inquiries, claims] = await Promise.all([listInquiries(tenant, { limit: 500 }), listClaims(tenant, { limit: 500 })]);
  const today = todayIso(new Date());
  const claimLabel = new Map(
    claims.map((c) => [c.id, [c.providerName ?? "בקשה", periodText(c.periodLabel)].filter(Boolean).join(" · ")] as const),
  );
  const items: InquiryListItem[] = inquiries.map((q) => ({
    id: q.id,
    claimId: q.claimId,
    claimLabel: q.claimId ? (claimLabel.get(q.claimId) ?? null) : null,
    topic: q.topic,
    channel: q.channel as InquiryChannelValue,
    occurredOn: isoOf(q.occurredAt) ?? today,
    contactName: q.contactName,
    summary: q.summary,
    followUpOn: q.followUpOn,
  }));
  const due = items.filter((i) => i.followUpOn && i.followUpOn <= today);
  const rest = items.filter((i) => !(i.followUpOn && i.followUpOn <= today));
  const claimOptions = claims.map((c) => ({ id: c.id, label: claimLabel.get(c.id) ?? "בקשה" }));

  return (
    <>
      <PageHeader
        title="בירורים"
        description="יומן שיחות ופניות מול המוקד, עם תזכורת לחזור ולבדוק."
        actions={
          <InquiryFormDialog
            today={today}
            claimOptions={claimOptions}
            trigger={
              <Button size="lg">
                <Plus aria-hidden="true" />
                תיעוד שיחה
              </Button>
            }
          />
        }
      />
      {items.length === 0 ? (
        <EmptyState
          icon={MessageSquareText}
          title="עוד אין בירורים ביומן"
          description="אחרי שיחה עם המוקד אפשר לרשום כאן מה סוכם, כדי לא להתחיל מההתחלה בפעם הבאה."
        />
      ) : (
        <div className="flex flex-col gap-8">
          {due.length > 0 ? (
            <section aria-labelledby="due-heading" className="flex flex-col gap-3">
              <h2 id="due-heading" className="text-xl font-bold text-brand-ink">
                הגיע הזמן לחזור ולבדוק
              </h2>
              <InquiryList items={due} today={today} claimOptions={claimOptions} />
            </section>
          ) : null}
          {rest.length > 0 ? (
            <section aria-labelledby="all-heading" className="flex flex-col gap-3">
              <h2 id="all-heading" className="text-xl font-bold text-brand-ink">
                {due.length > 0 ? "שאר הבירורים" : "כל הבירורים"}
              </h2>
              <InquiryList items={rest} today={today} claimOptions={claimOptions} />
            </section>
          ) : null}
        </div>
      )}
    </>
  );
}
