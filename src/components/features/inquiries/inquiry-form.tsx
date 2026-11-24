"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { DateInput, FormField, SegmentedChoice, notify } from "@/components/shared";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { saveInquiryAction } from "@/server/actions/inquiries";
import { NativeSelect } from "@/components/features/claims/native-select";
import { INQUIRY_CHANNELS, INQUIRY_CHANNEL_LABEL, type InquiryChannelValue } from "@/components/features/claims/labels";

export type InquiryData = {
  id: string;
  claimId: string | null;
  topic: string;
  channel: InquiryChannelValue;
  /** ISO date */
  occurredOn: string;
  contactName: string | null;
  summary: string | null;
  followUpOn: string | null;
};

export type ClaimOption = { id: string; label: string };

type Props = {
  /** Existing inquiry to edit; omit to log a new one. */
  inquiry?: InquiryData;
  /** Fixed claim (inside the claim page). When omitted the person may pick one (or none). */
  claimId?: string | null;
  claimOptions?: ClaimOption[];
  defaultTopic?: string;
  /** ISO date for the default "when" (today). Passed from the server so SSR and client agree. */
  today: string;
  trigger: ReactNode;
};

/** Log a call / contact with the Ministry: when, how, who, what was said and when to follow up. */
export function InquiryFormDialog({ inquiry, claimId, claimOptions, defaultTopic = "", today, trigger }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [topic, setTopic] = useState(inquiry?.topic ?? defaultTopic);
  const [channel, setChannel] = useState<InquiryChannelValue>(inquiry?.channel ?? "phone");
  const [on, setOn] = useState(inquiry?.occurredOn ?? today);
  const [contactName, setContactName] = useState(inquiry?.contactName ?? "");
  const [summary, setSummary] = useState(inquiry?.summary ?? "");
  const [followUpOn, setFollowUpOn] = useState(inquiry?.followUpOn ?? "");
  const [linked, setLinked] = useState<string>(inquiry?.claimId ?? claimId ?? "");
  const [error, setError] = useState<string | null>(null);

  const reset = () => {
    setTopic(inquiry?.topic ?? defaultTopic);
    setChannel(inquiry?.channel ?? "phone");
    setOn(inquiry?.occurredOn ?? today);
    setContactName(inquiry?.contactName ?? "");
    setSummary(inquiry?.summary ?? "");
    setFollowUpOn(inquiry?.followUpOn ?? "");
    setLinked(inquiry?.claimId ?? claimId ?? "");
    setError(null);
  };

  const submit = () => {
    if (!topic.trim()) return setError("כדאי לתת לבירור נושא קצר.");
    if (!on) return setError("אפשר להקליד תאריך כך: 31.12.2026, או לבחור מלוח השנה.");
    setError(null);
    startTransition(async () => {
      const res = await saveInquiryAction({
        id: inquiry?.id,
        claimId: linked || null,
        topic,
        channel,
        on,
        contactName,
        summary,
        followUpOn: followUpOn || null,
      });
      if (res.ok) {
        notify.saved();
        setOpen(false);
        router.refresh();
      } else {
        setError(res.error);
      }
    });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (v) reset();
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-lg">{inquiry ? "עריכת בירור" : "תיעוד שיחה או פנייה"}</DialogTitle>
          <DialogDescription className="text-base">
            רושמים מה דובר, ואם צריך, מתי לחזור ולבדוק.
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <FormField label="נושא" required>
            {(p) => <Input {...p} value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={200} />}
          </FormField>
          <FormField label="איך יצרת קשר" group>
            <SegmentedChoice
              aria-label="איך יצרת קשר"
              columns={2}
              value={channel}
              onValueChange={setChannel}
              options={INQUIRY_CHANNELS.map((c) => ({ value: c, label: INQUIRY_CHANNEL_LABEL[c] }))}
            />
          </FormField>
          <FormField label="מתי">
            {(p) => <DateInput {...p} value={on} onValueChange={setOn} max={today} />}
          </FormField>
          <FormField label="שם איש הקשר" showOptional>
            {(p) => <Input {...p} value={contactName} onChange={(e) => setContactName(e.target.value)} maxLength={120} />}
          </FormField>
          <FormField label="מה סוכם" showOptional>
            {(p) => <Textarea {...p} rows={4} value={summary} onChange={(e) => setSummary(e.target.value)} maxLength={2000} />}
          </FormField>
          <FormField label="לחזור ולבדוק בתאריך" showOptional description="נזכיר לך ביום הזה.">
            {(p) => <DateInput {...p} value={followUpOn} onValueChange={setFollowUpOn} min={on || undefined} />}
          </FormField>
          {claimOptions && claimId === undefined ? (
            <FormField label="קשור לבקשה" showOptional>
              {(p) => (
                <NativeSelect {...p} value={linked} onChange={(e) => setLinked(e.target.value)}>
                  <option value="">לא קשור לבקשה מסוימת</option>
                  {claimOptions.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </NativeSelect>
              )}
            </FormField>
          ) : null}
          {error ? (
            <p role="alert" className="rounded-lg surface-attention-soft px-3 py-2 text-base text-attention-soft-foreground">
              {error}
            </p>
          ) : null}
          <DialogFooter className="gap-2 sm:flex-row-reverse sm:justify-start">
            <Button type="submit" size="lg" disabled={pending}>
              {pending ? "שומר…" : "שמירה"}
            </Button>
            <Button type="button" variant="ghost" size="lg" onClick={() => setOpen(false)}>
              ביטול
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
