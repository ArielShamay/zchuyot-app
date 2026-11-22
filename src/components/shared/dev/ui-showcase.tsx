"use client";

import { Banknote, FileText, Stethoscope, Users } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  ActionCard,
  CameraCapture,
  CapMeter,
  ClaimStatusBadge,
  claimStatuses,
  ConfirmDialog,
  DateInput,
  DeadlineChip,
  EmptyState,
  ErrorState,
  FileDrop,
  FormField,
  ListRow,
  LoadingState,
  Money,
  MoneyInput,
  MoneyTrio,
  NextStepHint,
  notify,
  OfflineBanner,
  PageHeader,
  PageSection,
  PersonPicker,
  ProgressSteps,
  ProviderPicker,
  SectionList,
  SegmentedChoice,
  Snooze,
  SourceCitation,
  StatCard,
  StickyActionBar,
  Timeline,
  UnknownAmount,
  formatDate,
  formatMonth,
  formatSessions,
  formatReceipts,
  formatDays,
  type PickerOption,
} from "@/components/shared";

const NOW = new Date(2026, 10, 18);
const day = (offset: number) => new Date(2026, 10, 18 + offset);

const people = [
  { id: "p1", name: "אורי", relation: "בן" },
  { id: "p2", name: "דניאל", relation: "בן" },
  { id: "p3", name: "נועה", relation: "בת זוג" },
];
const providers = [
  { id: "v1", name: "אודי דוד", kind: "פסיכולוג מדריך" },
  { id: "v2", name: "אלי סבן", kind: "פיזיותרפיסט" },
];

export function UiShowcase() {
  const [amount, setAmount] = useState<number | null>(38700);
  const [date, setDate] = useState("2026-11-18");
  const [kind, setKind] = useState<"treatment" | "camp" | "other" | null>("treatment");
  const [person, setPerson] = useState<string | null>("p1");
  const [provider, setProvider] = useState<string | null>(null);
  const [provList, setProvList] = useState<PickerOption[]>(providers.map((p) => ({ id: p.id, label: p.name })));
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [lastFile, setLastFile] = useState<string>("");
  const [error, setError] = useState<string | undefined>("אפשר להשלים את הסכום כדי להמשיך.");

  return (
    <div className="flex flex-col">
      <OfflineBanner online={false} className="mb-4 rounded-lg" />
      <PageHeader
        title="ספריית רכיבים"
        description="דף פיתוח בלבד. כל הרכיבים המשותפים עם נתוני דוגמה (לא מוצג בפרודקשן)."
      />

      <PageSection title="פורמט" description="כלי עזר מ-format.ts">
        <ul className="list-disc ps-6 text-base">
          <li>
            תאריך: {formatDate("2026-11-18")} · {formatDate("2026-11-18", "long")}
          </li>
          <li>חודש: {formatMonth("2026-09")}</li>
          <li>
            ספירה: {formatSessions(1)}, {formatSessions(2)}, {formatReceipts(4)}, {formatDays(2)}
          </li>
        </ul>
      </PageSection>

      <PageSection title="כסף">
        <div className="flex flex-wrap items-center gap-4 text-lg">
          <Money agorot={152400} />
          <Money agorot={170718} />
          <Money agorot={25000} sign />
          <Money agorot={-25000} sign />
          <UnknownAmount />
        </div>
        <MoneyTrio requested={240000} expected={152400} received={152400} />
        <MoneyTrio
          requested={240000}
          expected={262400}
          received={238100}
          gapReason="תקרת תעריף"
        />
        <MoneyTrio requested={240000} expected={240000} received={190000} gapReason="לא ידוע" gapExplained={false} />
        <MoneyTrio requested={120000} expected={null} received={null} />
      </PageSection>

      <PageSection title="סטטוס">
        <div className="flex flex-wrap gap-2">
          {claimStatuses.map((s) => (
            <ClaimStatusBadge key={s} status={s} />
          ))}
        </div>
        <NextStepHint status="needs_completion" />
        <NextStepHint>לצלם את הקבלה החסרה ולהוסיף אותה לבקשה</NextStepHint>
      </PageSection>

      <PageSection title="כרטיסים">
        <ActionCard
          icon={<FileText />}
          title="סל ההגשה לאודי דוד מוכן"
          detail="4 קבלות, צפוי לחזור 1,524 ₪"
          primaryAction={{ label: "לפתוח את הסל", href: "/submissions" }}
          onSnooze={() => notify.info("בסדר, נזכיר לך מחר")}
        />
        <ActionCard
          icon={<Stethoscope />}
          tone="attention"
          title="האגף ביקש השלמה לבקשה"
          detail="נדרש מסמך אחד"
          primaryAction={{ label: "להשלמה", onClick: () => notify.info("נפתח") }}
        />
        <div className="grid grid-cols-2 gap-3">
          <StatCard label="כסף בדרך" value={<Money agorot={387000} />} icon={Banknote} hint="התלוש הבא בעוד 12 ימים" />
          <StatCard label="נכנס לאחרונה" value={<Money agorot={152400} />} tone="success" href="/money" />
        </div>
        <div className="rounded-xl bg-card ring-1 ring-foreground/10">
          <EmptyState title="אין משימות פתוחות ✓" description="הכול מעודכן. נחזור כשיהיה משהו חדש." />
        </div>
      </PageSection>

      <PageSection title="רשימות וציר זמן">
        <SectionList title="ספקים" action={<Button variant="link">הכול</Button>}>
          <ListRow icon={Stethoscope} title="אודי דוד" description="פסיכולוג מדריך" href="/providers/1" trailing={<Money agorot={38100} />} />
          <ListRow icon={Users} title="אלי סבן" description="פיזיותרפיסט" onClick={() => notify.info("נלחץ")} />
          <ListRow icon={FileText} title="שורה ללא פעולה" description="לא לחיצה" />
        </SectionList>
        <Timeline
          events={[
            { id: "1", title: "הוגשה", meta: formatDate("2026-09-23") },
            { id: "2", title: "בטיפול", meta: formatDate("2026-10-02"), state: "done" },
            { id: "3", title: "נדרשת השלמה", meta: formatDate("2026-10-20"), state: "attention", detail: "חסר פירוט תאריכים" },
            { id: "4", title: "תשלום 1", state: "current", meta: "התקבל בתלוש אוקטובר" },
            { id: "5", title: "תשלום 2", state: "upcoming", meta: "צפוי בתלוש הבא" },
          ]}
        />
      </PageSection>

      <PageSection title="התקדמות ותקרות">
        <ProgressSteps current={2} total={4} labels={["צילום", "פרטים", "בדיקה", "שמירה"]} />
        <CapMeter label="קייטנה דניאל 2026" used={120000} cap={170718} />
        <CapMeter label="Shikum.Me" used={210000} cap={660000} />
        <CapMeter label="שחייה" used={175000} cap={180000} />
        <CapMeter label="תקרה לא ידועה" used={50000} cap={null} />
        <div className="flex flex-wrap gap-2">
          <DeadlineChip date={day(7)} now={NOW} />
          <DeadlineChip date={day(30)} now={NOW} prefix="קבלות רפואה משלימה:" />
          <DeadlineChip date={day(-3)} now={NOW} />
          <DeadlineChip date={day(0)} now={NOW} />
        </div>
        <SourceCitation
          url="https://shikum.mod.gov.il/"
          fetchedAt="2026-11-18"
          quote="תקרת קייטנה לשנה: 1,707.18 ש״ח לילד."
        />
      </PageSection>

      <PageSection title="טפסים">
        <FormField label="סכום ששילמתי" description="אפשר להקליד עם פסיק או נקודה" required error={error}>
          {(p) => (
            <MoneyInput
              {...p}
              value={amount}
              onValueChange={(v) => {
                setAmount(v);
                setError(v === null ? "אפשר להשלים את הסכום כדי להמשיך." : undefined);
              }}
            />
          )}
        </FormField>
        <FormField label="תאריך הקבלה" showOptional>
          {(p) => <DateInput {...p} value={date} onValueChange={setDate} max="2026-12-31" />}
        </FormField>
        <FormField label="סוג ההוצאה" group>
          {(p) => (
            <SegmentedChoice
              aria-describedby={p["aria-describedby"]}
              value={kind}
              onValueChange={setKind}
              options={[
                { value: "treatment", label: "טיפול", description: "מפגשים אצל מטפל" },
                { value: "camp", label: "קייטנה" },
                { value: "other", label: "אחר" },
              ]}
            />
          )}
        </FormField>
        <FormField label="מוטב">
          {(p) => <PersonPicker {...p} people={people} value={person} onValueChange={setPerson} onAddNew={() => notify.info("נפתח טופס בן משפחה")} />}
        </FormField>
        <FormField label="ספק">
          {(p) => (
            <ProviderPicker
              {...p}
              providers={provList.map((o) => ({ id: o.id, name: o.label }))}
              value={provider}
              onValueChange={setProvider}
              onAddNew={(typed) => {
                const id = `new-${provList.length}`;
                setProvList((l) => [...l, { id, label: typed || "ספק חדש" }]);
                setProvider(id);
                notify.saved();
              }}
            />
          )}
        </FormField>
        <FormField label="קובץ">
          {(p) => <FileDrop {...p} onFiles={(f) => setLastFile(f.map((x) => x.name).join(", "))} multiple />}
        </FormField>
        {lastFile ? <p className="text-sm text-muted-foreground">נבחר: {lastFile}</p> : null}
        <CameraCapture onCapture={(f) => setLastFile(f.name)} onClear={() => setLastFile("")} />
      </PageSection>

      <PageSection title="חלונות ומשוב">
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setConfirmOpen(true)}>
            מחיקה (אישור אדום)
          </Button>
          <ConfirmDialog
            open={confirmOpen}
            onOpenChange={setConfirmOpen}
            destructive
            title="למחוק את הקבלה?"
            description="הקבלה תעבור לסל ותישמר 30 יום. אפשר לשחזר אותה."
            confirmLabel="מחיקה"
            onConfirm={() => notify.undo("הקבלה נמחקה", () => notify.saved("שוחזרה ✓"))}
          />
          <ConfirmDialog
            trigger={<Button variant="outline">אישור רגיל</Button>}
            title="להגיש את הסל?"
            description="נסמן את הבקשה כ״הוגשה״."
            confirmLabel="הגשתי"
            onConfirm={() => notify.saved()}
          />
          <Snooze onSnooze={(d) => notify.info(`נזכיר לך ב-${formatDate(d)}`)} />
          <Button variant="secondary" onClick={() => notify.saved()}>
            טוסט הצלחה
          </Button>
          <Button variant="secondary" onClick={() => notify.error(undefined, () => notify.saved())}>
            טוסט שגיאה רגוע
          </Button>
        </div>
        <LoadingState variant="list" />
        <LoadingState variant="cards" rows={1} />
        <div className="rounded-xl bg-card ring-1 ring-foreground/10">
          <ErrorState onRetry={() => notify.info("מנסים שוב…")} />
        </div>
      </PageSection>

      <StickyActionBar hint="צפוי לחזור: 387 ₪">
        <Button size="lg" onClick={() => notify.saved()}>
          שמירה
        </Button>
      </StickyActionBar>
    </div>
  );
}
