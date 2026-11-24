"use client";

import {
  Archive,
  BadgeCheck,
  CircleCheck,
  ClipboardList,
  FilePen,
  Hourglass,
  PackageCheck,
  Scale,
  Send,
  CircleOff,
  type LucideIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { DateInput, DeadlineChip, FormField, StickyActionBar, notify } from "@/components/shared";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { addDays } from "@/lib/engines/dates";
import { APPEAL_DEADLINE_DAYS } from "@/lib/engines/claim-state-machine";
import type { ClaimStatus } from "@/lib/domain-types";
import { transitionClaimAction } from "@/server/actions/claims";
import {
  CLAIM_CHANNELS,
  CLAIM_CHANNEL_LABEL,
  GAP_REASONS,
  GAP_REASON_LABEL,
  type ClaimChannel,
  type GapReasonValue,
} from "./labels";
import { NativeSelect } from "./native-select";

type Kind = "simple" | "submit" | "completion" | "reject" | "close";
type TargetUi = { label: string; icon: LucideIcon; title: string; description: string; confirm: string; kind: Kind };

function uiFor(from: ClaimStatus, to: ClaimStatus): TargetUi {
  switch (to) {
    case "ready":
      return { label: "סימון כמוכנה להגשה", icon: PackageCheck, title: "הבקשה מוכנה להגשה?", description: "הקבלות והמסמכים מוכנים, ונשאר להגיש באזור האישי.", confirm: "כן, מוכנה", kind: "simple" };
    case "draft":
      return { label: "חזרה לטיוטה", icon: FilePen, title: "להחזיר לטיוטה?", description: "אפשר להמשיך לערוך את הבקשה, והיא תחזור למצב טיוטה.", confirm: "חזרה לטיוטה", kind: "simple" };
    case "submitted":
      return from === "needs_completion"
        ? { label: "הגשתי את ההשלמה", icon: Send, title: "הגשת את ההשלמה?", description: "נחזור להמתין לתשובה מהאגף.", confirm: "כן, הגשתי", kind: "submit" }
        : from === "rejected"
          ? { label: "הגשתי מחדש", icon: Send, title: "הגשת את הבקשה מחדש?", description: "נתחיל שוב לעקוב אחרי הבקשה.", confirm: "כן, הגשתי", kind: "submit" }
          : { label: "הגשתי ✓", icon: Send, title: "הגשת את הבקשה?", description: "נתחיל לעקוב ונזכיר לך אם היא מתעכבת.", confirm: "כן, הגשתי", kind: "submit" };
    case "in_review":
      return { label: "האגף מטפל בבקשה", icon: Hourglass, title: "האגף התחיל לטפל?", description: "אפשר להוסיף הערה, אם יש.", confirm: "עדכון", kind: "simple" };
    case "needs_completion":
      return { label: "האגף ביקש השלמה", icon: ClipboardList, title: "מה האגף ביקש?", description: "נרשום את זה כמשימה, כדי שלא יישכח.", confirm: "שמירה ויצירת משימה", kind: "completion" };
    case "approved":
      return { label: "הבקשה אושרה", icon: CircleCheck, title: "האגף אישר את הבקשה?", description: "נחכה לתשלום בתלוש הקרוב.", confirm: "כן, אושרה", kind: "simple" };
    case "rejected":
      return { label: "הבקשה נדחתה", icon: CircleOff, title: "הבקשה נדחתה", description: "נרשום את הסיבה, ונעזור להחליט אם לקבל, להשיג או לערער.", confirm: "שמירה", kind: "reject" };
    case "appealed":
      return { label: "הגשתי ערעור", icon: Scale, title: "הגשת ערעור או השגה?", description: "אפשר להוסיף הערה, אם יש.", confirm: "כן, הגשתי", kind: "simple" };
    case "closed":
      return { label: "סגירת הבקשה", icon: Archive, title: "לסגור את הבקשה?", description: "אפשר לפתוח אותה שוב אם יתברר שחסר משהו.", confirm: "סגירה", kind: "close" };
    default:
      return { label: to, icon: BadgeCheck, title: "לעדכן סטטוס?", description: "", confirm: "עדכון", kind: "simple" };
  }
}

/** The one primary next move for each status. */
const PRIMARY: Partial<Record<ClaimStatus, ClaimStatus>> = {
  draft: "submitted",
  ready: "submitted",
  submitted: "in_review",
  in_review: "approved",
  needs_completion: "submitted",
  rejected: "appealed",
  appealed: "approved",
  partially_paid: "closed",
  paid: "closed",
};

type Props = {
  claimId: string;
  status: ClaimStatus;
  /** Targets the state machine allows right now (derived/system statuses already removed). */
  allowed: ClaimStatus[];
  /** Closing needs a gap reason because less than the target was received. */
  gapRequired: boolean;
  defaultGapReason: GapReasonValue | null;
  defaultChannel: ClaimChannel | null;
  defaultReference: string | null;
  today: string;
  canWrite: boolean;
};

export function ClaimTransitions({ claimId, status, allowed, gapRequired, defaultGapReason, defaultChannel, defaultReference, today, canWrite }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [active, setActive] = useState<ClaimStatus | null>(null);
  const [note, setNote] = useState("");
  const [missing, setMissing] = useState("");
  const [on, setOn] = useState(today);
  const [channel, setChannel] = useState<ClaimChannel>(defaultChannel ?? "personal_area");
  const [reference, setReference] = useState(defaultReference ?? "");
  const [gapReason, setGapReason] = useState<GapReasonValue | "">(defaultGapReason ?? "");
  const [gapNote, setGapNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  if (!canWrite) return null;

  const primaryTarget = PRIMARY[status] && allowed.includes(PRIMARY[status]!) ? PRIMARY[status]! : null;
  const others = allowed.filter((t) => t !== primaryTarget);

  const openDialog = (to: ClaimStatus) => {
    setNote("");
    setMissing("");
    setOn(today);
    setChannel(defaultChannel ?? "personal_area");
    setReference(defaultReference ?? "");
    setGapReason(defaultGapReason ?? "");
    setGapNote("");
    setError(null);
    setActive(to);
  };

  const ui = active ? uiFor(status, active) : null;

  const submit = () => {
    if (!active || !ui) return;
    if (ui.kind === "completion" && !missing.trim()) return setError("כדאי לרשום בקצרה מה האגף ביקש.");
    if (ui.kind === "reject" && !note.trim()) return setError("כדאי לרשום את סיבת הדחייה, כדי שנוכל לעזור בהחלטה על ההמשך.");
    if (ui.kind === "close" && gapRequired && !gapReason) return setError("נשאר פער בין הצפי למה שהתקבל. כדאי לבחור את סיבת הפער לפני סגירה.");
    if (ui.kind === "submit" && !on) return setError("אפשר להקליד תאריך כך: 31.12.2026, או לבחור מלוח השנה.");
    setError(null);
    startTransition(async () => {
      const res = await transitionClaimAction({
        claimId,
        to: active,
        note: note || undefined,
        missing: ui.kind === "completion" ? missing : undefined,
        on: ui.kind === "submit" ? on : undefined,
        channel: ui.kind === "submit" ? channel : undefined,
        modReferenceNumber: ui.kind === "submit" && reference ? reference : undefined,
        gapReason: ui.kind === "close" && gapReason ? gapReason : undefined,
        gapNote: ui.kind === "close" && gapNote ? gapNote : undefined,
      });
      if (res.ok) {
        notify.saved("הסטטוס עודכן ✓");
        setActive(null);
        router.refresh();
      } else setError(res.error);
    });
  };

  const primaryUi = primaryTarget ? uiFor(status, primaryTarget) : null;
  const PrimaryIcon = primaryUi?.icon;

  return (
    <>
      {others.length > 0 ? (
        <section aria-labelledby="transitions-heading" className="mb-8 flex flex-col gap-3">
          <h2 id="transitions-heading" className="text-xl font-bold text-brand-ink">
            עדכון סטטוס
          </h2>
          <p className="text-base text-muted-foreground">מה קרה עם הבקשה? אפשר לבחור רק מה שרלוונטי כרגע.</p>
          <div className="flex flex-wrap gap-2">
            {others.map((to) => {
              const u = uiFor(status, to);
              const Icon = u.icon;
              return (
                <Button key={to} variant="outline" onClick={() => openDialog(to)} data-transition={to}>
                  <Icon aria-hidden="true" />
                  {u.label}
                </Button>
              );
            })}
          </div>
        </section>
      ) : null}

      {primaryTarget && primaryUi && PrimaryIcon ? (
        <StickyActionBar>
          <Button size="lg" onClick={() => openDialog(primaryTarget)} data-transition={primaryTarget} data-primary="true">
            <PrimaryIcon aria-hidden="true" />
            {primaryUi.label}
          </Button>
        </StickyActionBar>
      ) : null}

      <Dialog open={active !== null} onOpenChange={(v) => !v && !pending && setActive(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
          {ui && active ? (
            <>
              <DialogHeader>
                <DialogTitle className="text-lg">{ui.title}</DialogTitle>
                {ui.description ? <DialogDescription className="text-base">{ui.description}</DialogDescription> : null}
              </DialogHeader>
              <form
                className="flex flex-col gap-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  submit();
                }}
              >
                {ui.kind === "submit" ? (
                  <>
                    <FormField label="מתי הגשת" required>
                      {(p) => <DateInput {...p} value={on} onValueChange={setOn} max={today} />}
                    </FormField>
                    <FormField label="איפה הגשת">
                      {(p) => (
                        <NativeSelect {...p} value={channel} onChange={(e) => setChannel(e.target.value as ClaimChannel)}>
                          {CLAIM_CHANNELS.map((c) => (
                            <option key={c} value={c}>
                              {CLAIM_CHANNEL_LABEL[c]}
                            </option>
                          ))}
                        </NativeSelect>
                      )}
                    </FormField>
                    <FormField label="מספר פנייה מהאגף" showOptional>
                      {(p) => <Input {...p} value={reference} onChange={(e) => setReference(e.target.value)} maxLength={60} dir="ltr" className="text-start" />}
                    </FormField>
                  </>
                ) : null}

                {ui.kind === "completion" ? (
                  <FormField label="מה חסר" required>
                    {(p) => <Textarea {...p} rows={3} value={missing} onChange={(e) => setMissing(e.target.value)} maxLength={500} />}
                  </FormField>
                ) : null}

                {ui.kind === "reject" ? (
                  <>
                    <FormField label="סיבת הדחייה" required>
                      {(p) => <Textarea {...p} rows={3} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />}
                    </FormField>
                    <div className="flex flex-col gap-2 rounded-lg bg-muted/50 p-3">
                      <p className="text-base">אפשר לערער על ההחלטה במשך {APPEAL_DEADLINE_DAYS} ימים.</p>
                      <DeadlineChip date={addDays(today, APPEAL_DEADLINE_DAYS)} now={today} prefix="ערעור עד" />
                    </div>
                  </>
                ) : null}

                {ui.kind === "close" ? (
                  <>
                    {gapRequired ? (
                      <FormField label="למה יש פער" required description="התקבל פחות ממה שציפינו. הסיבה עוזרת לנו להבין את התמונה.">
                        {(p) => (
                          <NativeSelect {...p} value={gapReason} onChange={(e) => setGapReason(e.target.value as GapReasonValue)}>
                            <option value="">בחירה…</option>
                            {GAP_REASONS.map((g) => (
                              <option key={g} value={g}>
                                {GAP_REASON_LABEL[g]}
                              </option>
                            ))}
                          </NativeSelect>
                        )}
                      </FormField>
                    ) : null}
                    <FormField label="הערה על הפער" showOptional={gapRequired}>
                      {(p) => <Textarea {...p} rows={2} value={gapNote} onChange={(e) => setGapNote(e.target.value)} maxLength={1000} />}
                    </FormField>
                  </>
                ) : null}

                {ui.kind === "simple" || ui.kind === "submit" ? (
                  <FormField label="הערה" showOptional>
                    {(p) => <Textarea {...p} rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />}
                  </FormField>
                ) : null}

                {error ? (
                  <p role="alert" className="rounded-lg surface-attention-soft px-3 py-2 text-base text-attention-soft-foreground">
                    {error}
                  </p>
                ) : null}
                <DialogFooter className="gap-2 sm:flex-row-reverse sm:justify-start">
                  <Button type="submit" size="lg" disabled={pending}>
                    {pending ? "שומר…" : ui.confirm}
                  </Button>
                  <Button type="button" variant="ghost" size="lg" disabled={pending} onClick={() => setActive(null)}>
                    ביטול
                  </Button>
                </DialogFooter>
              </form>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
