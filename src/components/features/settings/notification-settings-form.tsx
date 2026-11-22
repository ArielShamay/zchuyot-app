"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { FormField, PageSection, notify } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveNotificationPrefsAction } from "@/server/actions/notifications";
import { NOTIFICATION_KIND_LABELS } from "./notification-kinds";
import { PushToggle } from "./push-toggle";

type Props = {
  initial: { channels: string[]; quietHoursStart: string; quietHoursEnd: string; submissionDay: number; mutedKinds: string[] };
  email: string;
};

const hhmm = (t: string) => t.slice(0, 5);

function CheckRow({ id, checked, onChange, label, hint, disabled }: { id: string; checked: boolean; onChange?: (v: boolean) => void; label: string; hint?: string; disabled?: boolean }) {
  return (
    <label htmlFor={id} className="flex min-h-14 cursor-pointer items-start gap-3 rounded-xl bg-card p-3 ring-1 ring-foreground/10 has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-ring">
      <input id={id} type="checkbox" className="mt-1 size-6 shrink-0 accent-[var(--primary)]" checked={checked} disabled={disabled} onChange={(e) => onChange?.(e.target.checked)} />
      <span className="flex flex-col">
        <span className="text-base font-medium">{label}</span>
        {hint ? <span className="text-sm text-muted-foreground">{hint}</span> : null}
      </span>
    </label>
  );
}

export function NotificationSettingsForm({ initial, email }: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [emailOn, setEmailOn] = useState(initial.channels.includes("email"));
  const [pushOn, setPushOn] = useState(initial.channels.includes("push"));
  const [quietStart, setQuietStart] = useState(hhmm(initial.quietHoursStart));
  const [quietEnd, setQuietEnd] = useState(hhmm(initial.quietHoursEnd));
  const [day, setDay] = useState(String(initial.submissionDay));
  const [muted, setMuted] = useState(new Set(initial.mutedKinds));
  const [error, setError] = useState<string | undefined>();

  function save() {
    const n = Number(day);
    if (!Number.isInteger(n) || n < 1 || n > 28) return setError("יום ההגשה צריך להיות מספר בין 1 ל־28.");
    setError(undefined);
    start(async () => {
      const res = await saveNotificationPrefsAction({
        channels: [...(emailOn ? (["email"] as const) : []), ...(pushOn ? (["push"] as const) : [])],
        quietHoursStart: quietStart,
        quietHoursEnd: quietEnd,
        submissionDay: n,
        mutedKinds: [...muted],
      });
      if (res.ok) {
        notify.saved("ההגדרות נשמרו ✓");
        router.refresh();
      } else notify.error(res.error);
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <PageSection title="איך לקבל התראות" description="התראות באפליקציה תמיד פעילות. אפשר להוסיף עוד דרכים.">
        <CheckRow id="ch-inapp" checked disabled label="באפליקציה" hint="תמיד פעיל, בלי להפריע לך" />
        <CheckRow id="ch-email" checked={emailOn} onChange={setEmailOn} label="במייל" hint={`נשלח אל ${email}`} />
        <CheckRow id="ch-push" checked={pushOn} onChange={setPushOn} label="התראה במכשיר" hint="מופיעה גם כשהאפליקציה סגורה" />
        <div className="rounded-xl bg-card p-3 ring-1 ring-foreground/10">
          <PushToggle onChange={setPushOn} />
        </div>
      </PageSection>

      <PageSection title="שעות שקטות" description="במהלך השעות האלה לא נשלח מייל או התראה למכשיר. ההתראות יחכו לך עד הבוקר.">
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label="מתחילות ב־">{(p) => <Input {...p} type="time" value={quietStart} onChange={(e) => setQuietStart(e.target.value)} className="h-12" />}</FormField>
          <FormField label="מסתיימות ב־">{(p) => <Input {...p} type="time" value={quietEnd} onChange={(e) => setQuietEnd(e.target.value)} className="h-12" />}</FormField>
        </div>
      </PageSection>

      <PageSection title="יום ההגשה החודשי" description="באיזה יום בחודש נזכיר לך להגיש את הקבלות. ברירת המחדל היא 23.">
        <FormField label="יום בחודש (1–28)" error={error}>
          {(p) => <Input {...p} type="number" inputMode="numeric" min={1} max={28} value={day} onChange={(e) => setDay(e.target.value)} className="h-12 max-w-32" />}
        </FormField>
      </PageSection>

      <PageSection title="על מה לא להתריע" description="סמנו נושאים שלא מעניינים אתכם. אפשר לשנות בכל רגע.">
        <div className="flex flex-col gap-2">
          {NOTIFICATION_KIND_LABELS.map((k) => (
            <CheckRow
              key={k.kind}
              id={`mute-${k.kind}`}
              checked={muted.has(k.kind)}
              onChange={(v) =>
                setMuted((prev) => {
                  const next = new Set(prev);
                  if (v) next.add(k.kind);
                  else next.delete(k.kind);
                  return next;
                })
              }
              label={`לא להתריע: ${k.label}`}
              hint={k.hint}
            />
          ))}
        </div>
      </PageSection>

      <div>
        <Button size="lg" onClick={save} disabled={pending}>
          שמירה
        </Button>
      </div>
    </div>
  );
}
