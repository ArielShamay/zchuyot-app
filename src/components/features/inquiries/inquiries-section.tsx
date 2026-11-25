import { MessageSquareText, Plus } from "lucide-react";
import { EmptyState } from "@/components/shared";
import { isoOf, periodText, type InquiryChannelValue } from "@/components/features/claims/labels";
import { InquiryFormDialog } from "@/components/features/inquiries/inquiry-form";
import { InquiryList, type InquiryListItem } from "@/components/features/inquiries/inquiry-list";
import { Button } from "@/components/ui/button";
import type { TenantContext } from "@/lib/tenant";
import { listClaims, listInquiries } from "@/server/dal";

/** The inquiries log (calls with the call centre), shown as a tab of "משימות ובירורים". */
export async function InquiriesSection({ tenant, today, canWrite }: { tenant: TenantContext; today: string; canWrite: boolean }) {
  const [inquiries, claims] = await Promise.all([listInquiries(tenant, { limit: 500 }), listClaims(tenant, { limit: 500 })]);
  const claimLabel = new Map(claims.map((c) => [c.id, [c.providerName ?? "בקשה", periodText(c.periodLabel)].filter(Boolean).join(" · ")] as const));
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
    <div className="flex flex-col gap-4">
      <p className="text-base text-muted-foreground">יומן שיחות ופניות מול המוקד. תאריך מעקב יוצר משימה עם תזכורת.</p>
      {canWrite ? (
        <div>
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
        </div>
      ) : null}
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
    </div>
  );
}
