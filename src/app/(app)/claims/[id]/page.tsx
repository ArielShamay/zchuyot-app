import { ChevronRight, Phone, ScrollText } from "lucide-react";
import Link from "next/link";
import {
  DeadlineChip,
  EmptyState,
  MoneyTrio,
  NextStepHint,
  PageHeader,
  PageSection,
  Timeline,
  claimStatusLabel,
  formatDate,
  formatMoment,
  formatMoney,
  type TimelineEvent,
} from "@/components/shared";
import { ClaimDetailsEditor, ClaimExpenses, DeleteClaimButton } from "@/components/features/claims/claim-edit";
import { AddClaimPayment, ResubmitClaimButton } from "@/components/features/claims/claim-actions";
import { ClaimTransitions } from "@/components/features/claims/claim-transitions";
import { CopyButton } from "@/components/features/claims/copy-button";
import { ClaimStatusPicker, MoneyReceivedButton } from "@/components/features/claims/status-pickers";
import { AWAITING_MONEY } from "@/lib/engines/claim-state-machine";
import {
  CLAIM_CHANNEL_LABEL,
  GAP_REASON_LABEL,
  isoOf,
  periodText,
  type ClaimChannel,
  type GapReasonValue,
  type InquiryChannelValue,
} from "@/components/features/claims/labels";
import { InquiryFormDialog } from "@/components/features/inquiries/inquiry-form";
import { InquiryList } from "@/components/features/inquiries/inquiry-list";
import { Button } from "@/components/ui/button";
import type { ClaimStatus } from "@/lib/domain-types";
import { APPEAL_DEADLINE_DAYS, TRANSITIONS, addDays, canTransition, classifyGap, todayIso } from "@/lib/engines";
import { canWrite } from "@/lib/tenant";
import {
  PAYABLE_CLAIM_STATUSES,
  getClaim,
  getEntitlementById,
  getResubmissionLinks,
  listExpenses,
  listFamilyMembers,
  listInquiries,
  listOfficialContacts,
} from "@/server/dal";
import { loadRelatedTasks } from "@/server/services/task-items";
import { RelatedTasks } from "@/components/features/tasks/tasks-view";
import { requireSession } from "@/server/session";

export const metadata = { title: "פרטי בקשה" };
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f-]{36}$/i;
const DERIVED: ClaimStatus[] = ["paid", "partially_paid"];
const EDITABLE: ClaimStatus[] = ["draft", "ready"];

function NotFound() {
  return (
    <>
      <PageHeader title="הבקשה לא נמצאה" />
      <EmptyState
        icon={ScrollText}
        title="לא מצאנו את הבקשה הזו"
        description="ייתכן שהיא נמחקה, או שהקישור לא מדויק."
        action={
          <Button asChild size="lg">
            <Link href="/claims">חזרה לכל הבקשות</Link>
          </Button>
        }
      />
    </>
  );
}

export default async function ClaimPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return <NotFound />;
  const { tenant } = await requireSession();
  const data = await getClaim(tenant, id);
  if (!data) return <NotFound />;

  const { claim, expenses, events, allocations, receivedAgorot } = data;
  const status = claim.status as ClaimStatus;
  const now = new Date();
  const today = todayIso(now);
  const write = canWrite(tenant);
  const editable = EDITABLE.includes(status);

  const [entitlement, inquiries, tasks, contacts, pending, links, members] = await Promise.all([
    claim.entitlementId ? getEntitlementById(claim.entitlementId) : Promise.resolve(null),
    listInquiries(tenant, { claimId: id, limit: 100 }),
    loadRelatedTasks(tenant, "claim", id),
    listOfficialContacts(),
    editable && claim.providerId
      ? listExpenses(tenant, { status: "pending_submission", unclaimedOnly: true, providerId: claim.providerId, limit: 200 })
      : Promise.resolve([]),
    getResubmissionLinks(tenant, id),
    listFamilyMembers(tenant, { includeInactive: true }),
  ]);
  const memberName = new Map(members.map((m) => [m.id, m.name]));

  const title = [data.providerName ?? "בקשה להחזר", periodText(claim.periodLabel)].filter(Boolean).join(" · ");

  // ---- gap ----
  const lastPayment = allocations.length > 0 ? allocations[allocations.length - 1].receivedOn : null;
  const classified = classifyGap({
    status,
    requestedAgorot: claim.requestedAgorot,
    expectedAgorot: claim.expectedAgorot,
    receivedAgorot,
    expenses: expenses.map((e) => ({ amountPaidAgorot: e.amountPaidAgorot, expectedRefundAgorot: e.expectedRefundAgorot, expectedStatus: e.expectedStatus })),
    lastActivityOn: lastPayment ?? isoOf(claim.submittedAt),
    today,
  });
  const showGap = receivedAgorot > 0 || ["partially_paid", "paid", "closed"].includes(status);
  const gap = showGap && claim.expectedAgorot !== null ? receivedAgorot - claim.expectedAgorot : null;
  const reasonKey = (claim.gapReason ?? (gap !== null && gap !== 0 ? classified.reason : null)) as GapReasonValue | null;

  // ---- timeline ----
  type Item = TimelineEvent & { at: number };
  const items: Item[] = [
    ...events.map((e) => ({
      id: `e-${e.id}`,
      at: e.at.getTime(),
      title: claimStatusLabel(e.toStatus as ClaimStatus),
      meta: formatMoment(e.at),
      detail: e.note ?? undefined,
      state: "done" as const,
    })),
    ...allocations.map((a) => ({
      id: `p-${a.allocationId}`,
      at: new Date(`${a.receivedOn}T12:00:00`).getTime(),
      title: "התקבל תשלום",
      meta: formatDate(a.receivedOn),
      detail: formatMoney(a.amountAgorot),
      state: "done" as const,
    })),
  ].sort((a, b) => a.at - b.at);
  const open = !["paid", "closed"].includes(status);
  if (items.length > 0 && open) items[items.length - 1] = { ...items[items.length - 1], state: status === "needs_completion" || status === "rejected" ? "attention" : "current" };
  const timeline: TimelineEvent[] = items.map((it) => ({ id: it.id, title: it.title, meta: it.meta, detail: it.detail, state: it.state }));
  if (["submitted", "in_review", "approved", "appealed"].includes(status) && (claim.expectedAgorot === null || receivedAgorot < claim.expectedAgorot)) {
    timeline.push({ id: "upcoming", title: "תשלום בתלוש הקרוב", meta: "עוד לא התקבל", state: "upcoming" });
  }

  // ---- state machine ----
  const allowed = TRANSITIONS[status].filter(
    (to) =>
      !DERIVED.includes(to) &&
      canTransition(status, to, {
        expenseCount: expenses.length,
        allocatedAgorot: receivedAgorot,
        expectedAgorot: claim.expectedAgorot,
        requestedAgorot: claim.requestedAgorot,
        gapReason: "unknown",
        note: "x",
      }).ok,
  );
  const closeTarget = claim.expectedAgorot ?? claim.requestedAgorot;
  const gapRequired = receivedAgorot < closeTarget;
  const canAddPayment = write && (PAYABLE_CLAIM_STATUSES as readonly string[]).includes(status);
  const canResubmit = write && expenses.length > 0 && (status === "rejected" || (status === "closed" && gapRequired));

  // ---- rejection / completion context ----
  const lastReject = [...events].reverse().find((e) => e.toStatus === "rejected");
  const lastCompletion = [...events].reverse().find((e) => e.toStatus === "needs_completion");
  const appealBy = status === "rejected" && lastReject ? addDays(isoOf(lastReject.at) ?? today, APPEAL_DEADLINE_DAYS) : null;

  // ---- call card ----
  const phones = contacts.filter((c) => c.kind === "phone");
  const phone = phones.find((c) => c.labelHe.includes("מוקד")) ?? phones[0] ?? null;
  const callText = [
    `מספר פנייה: ${claim.modReferenceNumber ?? "עוד אין"}`,
    claim.submittedAt ? `תאריך הגשה: ${formatDate(claim.submittedAt)}` : "עוד לא הוגשה",
    `ספק: ${data.providerName ?? "כמה ספקים"}`,
    claim.periodLabel ? `תקופה: ${periodText(claim.periodLabel)}` : null,
    `סכום הבקשה: ${formatMoney(claim.requestedAgorot)}`,
    claim.expectedAgorot !== null ? `החזר צפוי: ${formatMoney(claim.expectedAgorot)}` : null,
    receivedAgorot > 0 ? `התקבל עד עכשיו: ${formatMoney(receivedAgorot)}` : null,
    `סטטוס: ${claimStatusLabel(status)}`,
  ]
    .filter(Boolean)
    .join("\n");

  const channel = (claim.channel ?? null) as ClaimChannel | null;
  const toRow = (e: (typeof expenses)[number]) => ({
    id: e.id,
    serial: e.serial,
    memberName: memberName.get(e.familyMemberId) ?? null,
    serviceDate: e.serviceDate,
    receiptNumber: e.receiptNumber,
    amountAgorot: e.amountPaidAgorot,
    expectedAgorot: e.expectedRefundAgorot,
  });

  return (
    <>
      <PageHeader
        eyebrow={
          <Link href="/claims" className="inline-flex min-h-11 items-center gap-1 font-medium text-primary underline underline-offset-4">
            <ChevronRight className="size-4 rtl:rotate-0 ltr:rotate-180" aria-hidden="true" />
            כל הבקשות
          </Link>
        }
        title={title}
        description={entitlement?.nameHe}
      />

      <div className="mb-8 flex flex-col gap-3 rounded-[12px] bg-card p-4 ring-1 ring-border">
        <div className="flex flex-wrap items-center gap-2">
          <ClaimStatusPicker
            claimId={claim.id}
            status={status}
            canWrite={write}
            receiptCount={expenses.length}
            receivedAgorot={receivedAgorot}
            variant="cell"
            badgeClassName="w-auto min-w-44 px-5 text-base"
          />
          {write ? <span className="text-sm text-muted-foreground">לחיצה על הסטטוס משנה אותו</span> : null}
          {appealBy ? <DeadlineChip date={appealBy} now={today} prefix="אפשר לערער עד" /> : null}
        </div>
        <NextStepHint status={status} />
        {status === "needs_completion" && lastCompletion?.note ? (
          <p className="rounded-[12px] surface-attention-soft px-3 py-2 text-base text-attention-soft-foreground">
            מה האגף ביקש: {lastCompletion.note}
          </p>
        ) : null}
        {status === "rejected" && lastReject?.note ? (
          <p className="rounded-[12px] surface-attention-soft px-3 py-2 text-base text-attention-soft-foreground">סיבת הדחייה: {lastReject.note}</p>
        ) : null}
      </div>

      {links.from || links.to.length > 0 ? (
        <div className="mb-8 flex flex-col gap-1 text-base" data-testid="resubmission-links">
          {links.from ? (
            <p>
              הוגשה מחדש מבקשה{" "}
              <Link href={`/claims/${links.from.id}`} className="font-medium text-primary underline underline-offset-4">
                {links.from.label}
              </Link>
            </p>
          ) : null}
          {links.to.map((l) => (
            <p key={l.id}>
              הוגשה מחדש בבקשה{" "}
              <Link href={`/claims/${l.id}`} className="font-medium text-primary underline underline-offset-4">
                {l.label}
              </Link>
            </p>
          ))}
        </div>
      ) : null}

      {canAddPayment || canResubmit || (write && AWAITING_MONEY.includes(status)) ? (
        <div className="mb-8 flex flex-wrap gap-2" data-testid="claim-actions">
          {write && AWAITING_MONEY.includes(status) ? <MoneyReceivedButton claimId={claim.id} /> : null}
          {canAddPayment ? <AddClaimPayment claimId={claim.id} today={today} /> : null}
          {canResubmit ? <ResubmitClaimButton claimId={claim.id} /> : null}
        </div>
      ) : null}

      <PageSection title="הכסף בבקשה">
        <MoneyTrio
          requested={claim.requestedAgorot}
          expected={claim.expectedAgorot}
          received={receivedAgorot}
          gap={gap}
          gapReason={gap !== null && gap !== 0 && reasonKey ? GAP_REASON_LABEL[reasonKey] : undefined}
          gapExplained={Boolean(claim.gapReason) || classified.explained}
        />
        {gap !== null && gap !== 0 ? (
          <div className="flex flex-col gap-1 text-base">
            <p>{classified.explanationHe}</p>
            {classified.actionHe ? <p className="text-muted-foreground">מה אפשר לעשות: {classified.actionHe}</p> : null}
            {claim.gapNote ? <p className="text-muted-foreground">הערה: {claim.gapNote}</p> : null}
          </div>
        ) : null}
        {claim.expectedAgorot === null && expenses.length > 0 ? (
          <p className="text-base text-muted-foreground">בחלק מהקבלות התעריף הרשמי עוד לא ידוע, ולכן אין החזר צפוי כולל.</p>
        ) : null}
      </PageSection>

      <PageSection title="קבלות בבקשה" description={editable ? "אפשר להוציא קבלה מהבקשה או להוסיף קבלה של אותו ספק." : undefined}>
        <ClaimExpenses
          claimId={claim.id}
          expenses={expenses.map(toRow)}
          addable={pending.map(toRow)}
          editable={editable && write}
        />
      </PageSection>

      <PageSection title="מה קרה עד עכשיו">
        <div className="rounded-[12px] bg-card p-4 ring-1 ring-border">
          <Timeline events={timeline} />
        </div>
      </PageSection>

      <PageSection title="פרטי ההגשה">
        <dl className="grid grid-cols-1 gap-x-6 gap-y-3 rounded-[12px] bg-card p-4 ring-1 ring-border sm:grid-cols-3">
          <div>
            <dt className="text-sm text-muted-foreground">ערוץ הגשה</dt>
            <dd className="text-base font-semibold text-brand-ink">{channel ? CLAIM_CHANNEL_LABEL[channel] : "לא צוין"}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">מספר פנייה</dt>
            <dd className="text-base font-semibold text-brand-ink" dir="ltr" style={{ textAlign: "start" }}>
              {claim.modReferenceNumber ?? "עוד אין"}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">תאריך הגשה</dt>
            <dd className="text-base font-semibold text-brand-ink">{claim.submittedAt ? formatMoment(claim.submittedAt) : "עוד לא הוגשה"}</dd>
          </div>
        </dl>
        {write ? (
          <div>
            <ClaimDetailsEditor claimId={claim.id} channel={channel} reference={claim.modReferenceNumber} />
          </div>
        ) : null}
      </PageSection>

      <PageSection
        title="פרטים לשיחה עם המוקד"
        description="הכול במקום אחד, כדי שלא תצטרכו לחפש באמצע השיחה."
      >
        <div className="flex flex-col gap-3 rounded-[12px] bg-card p-4 ring-1 ring-border" data-slot="call-card">
          <pre dir="rtl" className="font-sans text-base whitespace-pre-wrap">
            {callText}
          </pre>
          <div className="flex flex-wrap items-center gap-2">
            <CopyButton text={callText} label="העתקת הפרטים" />
            {phone ? (
              <Button asChild variant="outline">
                <a href={`tel:${phone.value.replace(/[^\d+]/g, "")}`}>
                  <Phone aria-hidden="true" />
                  <span>{phone.labelHe}: </span>
                  <bdi dir="ltr">{phone.value}</bdi>
                </a>
              </Button>
            ) : null}
          </div>
          {phone?.hoursHe ? <p className="text-sm text-muted-foreground">שעות מענה: {phone.hoursHe}</p> : null}
          {!phone ? <p className="text-sm text-muted-foreground">מספר הטלפון של המוקד לא פורסם באתר הרשמי.</p> : null}
        </div>
      </PageSection>

      <PageSection
        title="בירורים"
        action={
          write ? (
            <InquiryFormDialog
              claimId={claim.id}
              today={today}
              defaultTopic={`בירור על בקשה: ${title}`}
              trigger={<Button variant="outline">תיעוד שיחה</Button>}
            />
          ) : undefined
        }
      >
        {inquiries.length === 0 ? (
          <p className="text-base text-muted-foreground">עוד לא תועדו שיחות על הבקשה הזו.</p>
        ) : (
          <InquiryList
            claimId={claim.id}
            today={today}
            items={inquiries.map((q) => ({
              id: q.id,
              claimId: q.claimId,
              topic: q.topic,
              channel: q.channel as InquiryChannelValue,
              occurredOn: isoOf(q.occurredAt) ?? today,
              contactName: q.contactName,
              summary: q.summary,
              followUpOn: q.followUpOn,
            }))}
          />
        )}
      </PageSection>

      <PageSection title="משימות של הבקשה">
        <RelatedTasks tasks={tasks} related={{ type: "claim", id: claim.id, label: title }} today={today} canWrite={write} />
      </PageSection>

      {editable && write ? (
        <div className="mb-8">
          <DeleteClaimButton claimId={claim.id} />
        </div>
      ) : null}

      <ClaimTransitions
        claimId={claim.id}
        status={status}
        allowed={allowed}
        gapRequired={gapRequired}
        defaultGapReason={(claim.gapReason ?? null) as GapReasonValue | null}
        defaultChannel={channel}
        defaultReference={claim.modReferenceNumber}
        today={today}
        canWrite={write}
      />
    </>
  );
}
