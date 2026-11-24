"use client";

import { ArrowRight, FileSpreadsheet, TriangleAlert, Upload } from "lucide-react";
import Link from "next/link";
import { useMemo, useRef, useState, useTransition } from "react";
import { Money, ProgressSteps, formatDate, notify, PageSection } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { commitImportAction, parseImportFileAction, type ParsedSheet } from "@/server/actions/import";
import type { ImportSummary } from "@/server/actions/import-core";
import {
  FIELD_LABELS,
  IMPORT_FIELDS,
  TARGET_STATUSES,
  TARGET_STATUS_LABELS,
  buildPreview,
  collectStatusTexts,
  guessMapping,
  isRowImportable,
  summarizePreview,
  type ImportField,
  type Mapping,
  type PreviewRow,
  type TargetStatus,
} from "./logic";

type Props = {
  entitlements: { id: string; name: string }[];
  familyMembers: { id: string; name: string }[];
  todayIso: string;
};

const selectClass =
  "h-12 w-full rounded-lg border border-input bg-background px-3 text-base focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring";
const REQUIRED: ImportField[] = ["date", "requested"];
const PREVIEW_LIMIT = 150;

export function ImportWizard({ entitlements, familyMembers, todayIso }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [sheets, setSheets] = useState<ParsedSheet[]>([]);
  const [sheetIdx, setSheetIdx] = useState(0);
  const [mapping, setMapping] = useState<Mapping>({});
  const [statusMap, setStatusMap] = useState<Record<string, TargetStatus>>({});
  const [rows, setRows] = useState<PreviewRow[]>([]);
  const [onlyAttention, setOnlyAttention] = useState(false);
  const [entitlementId, setEntitlementId] = useState(entitlements[0]?.id ?? "");
  const [defaultBeneficiary, setDefaultBeneficiary] = useState("");
  const [summary, setSummary] = useState<ImportSummary | null>(null);

  const sheet = sheets[sheetIdx];
  const statusTexts = useMemo(() => (sheet ? collectStatusTexts(sheet.rows, mapping) : []), [sheet, mapping]);
  const missingRequired = REQUIRED.filter((f) => mapping[f] === undefined);
  const stats = useMemo(() => summarizePreview(rows), [rows]);

  function upload(file: File | undefined) {
    if (!file) return;
    setError(null);
    start(async () => {
      const fd = new FormData();
      fd.set("file", file);
      const res = await parseImportFileAction(fd);
      if (!res.ok) return setError(res.error);
      setSheets(res.data.sheets);
      pickSheet(res.data.sheets, 0);
      setStep(2);
    });
  }

  function pickSheet(all: ParsedSheet[], idx: number) {
    setSheetIdx(idx);
    setMapping(guessMapping(all[idx].headers));
    setStatusMap({});
  }

  function toPreview() {
    if (!sheet) return;
    const effective: Record<string, TargetStatus> = { ...statusMap };
    for (const s of statusTexts) if (!effective[s.key] && s.guess) effective[s.key] = s.guess;
    setRows(buildPreview(sheet.rows, sheet.headerRowNumber + 1, mapping, { todayIso, statusMap: effective }));
    setStep(3);
  }

  function patchRow(i: number, patch: Partial<PreviewRow>) {
    setRows((prev) => prev.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  }

  function commit() {
    const ready = rows.filter(isRowImportable);
    setError(null);
    start(async () => {
      const res = await commitImportAction({
        rows: ready.map((r) => ({
          rowNumber: r.rowNumber,
          date: r.date as string,
          provider: r.provider,
          beneficiary: r.beneficiary,
          description: r.description,
          requestedAgorot: r.requestedAgorot as number,
          payments: r.payments,
          status: r.status,
          notes: r.notes,
        })),
        entitlementId,
        defaultBeneficiaryId: defaultBeneficiary || null,
      });
      if (!res.ok) return setError(res.error);
      setSummary(res.data);
      setStep(4);
      notify.saved("הייבוא הסתיים ✓");
    });
  }

  const shown = (onlyAttention ? rows.filter((r) => r.issues.some((i) => i.level !== "info")) : rows).slice(0, PREVIEW_LIMIT);

  return (
    <div className="flex flex-col gap-6" data-testid="import-wizard">
      <ProgressSteps current={step - 1} total={4} labels={["קובץ", "עמודות", "בדיקה", "סיכום"]} />
      {error ? (
        <p role="alert" className="rounded-lg surface-attention-soft p-3 text-base text-attention-soft-foreground">
          {error}
        </p>
      ) : null}

      {step === 1 ? (
        <PageSection title="בחירת קובץ" description="קובץ אקסל (xlsx) או CSV עם שורה לכל הוצאה או בקשה. הקובץ נקרא בזיכרון בלבד ולא נשמר.">
          <input ref={fileRef} type="file" accept=".xlsx,.csv" className="sr-only" aria-label="בחירת קובץ לייבוא" data-testid="import-file" onChange={(e) => upload(e.target.files?.[0])} />
          <Button size="lg" className="w-fit" disabled={pending} onClick={() => fileRef.current?.click()}>
            <Upload aria-hidden="true" />
            {pending ? "קוראים את הקובץ…" : "בחירת קובץ"}
          </Button>
          <p className="text-sm text-muted-foreground">אין צורך בפורמט מיוחד: בשלב הבא נתאים את העמודות. שורות כפולות לא ייווצרו פעמיים, אז אפשר לייבא שוב בלי חשש.</p>
        </PageSection>
      ) : null}

      {step === 2 && sheet ? (
        <>
          {sheets.length > 1 ? (
            <PageSection title="איזה גיליון לייבא?">
              <select aria-label="גיליון" className={selectClass} value={sheetIdx} onChange={(e) => pickSheet(sheets, Number(e.target.value))}>
                {sheets.map((s, i) => (
                  <option key={s.name} value={i}>
                    {s.name} ({s.rows.length} שורות)
                  </option>
                ))}
              </select>
            </PageSection>
          ) : null}
          <PageSection title="התאמת עמודות" description={`זיהינו את העמודות לפי הכותרות (שורה ${sheet.headerRowNumber}). אפשר לתקן. תאריך וסכום שהתבקש הם חובה, השאר לא.`}>
            <div className="grid gap-3 sm:grid-cols-2">
              {IMPORT_FIELDS.map((f) => (
                <label key={f} className="flex flex-col gap-1.5 text-base">
                  <span className="font-medium">
                    {FIELD_LABELS[f]}
                    {REQUIRED.includes(f) ? " *" : ""}
                  </span>
                  <select
                    className={selectClass}
                    value={mapping[f] ?? ""}
                    onChange={(e) => setMapping((m) => ({ ...m, [f]: e.target.value === "" ? undefined : Number(e.target.value) }))}
                  >
                    <option value="">לא קיים בקובץ</option>
                    {sheet.headers.map((h, i) => (
                      <option key={i} value={i}>
                        {h}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          </PageSection>

          {statusTexts.length > 0 ? (
            <PageSection title="מה משמעות הסטטוסים?" description="בחרו לכל ניסוח איך להציג אותו אצלנו. ניחשנו לפי המילים.">
              <ul className="divide-y overflow-hidden rounded-[12px] bg-card ring-1 ring-border">
                {statusTexts.map((s) => (
                  <li key={s.key} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between">
                    <span className="text-base">
                      ״{s.text}״ <span className="text-sm text-muted-foreground">({s.count} שורות)</span>
                    </span>
                    <select
                      aria-label={`משמעות הסטטוס ${s.text}`}
                      className={`${selectClass} sm:max-w-56`}
                      value={statusMap[s.key] ?? s.guess ?? ""}
                      onChange={(e) => setStatusMap((m) => ({ ...m, [s.key]: e.target.value as TargetStatus }))}
                    >
                      {!s.guess ? <option value="">לא ברור (לפי הסכומים)</option> : null}
                      {TARGET_STATUSES.map((t) => (
                        <option key={t} value={t}>
                          {TARGET_STATUS_LABELS[t]}
                        </option>
                      ))}
                    </select>
                  </li>
                ))}
              </ul>
            </PageSection>
          ) : null}

          <PageSection title="ברירות מחדל" description="לשורות שאין בהן מוטב, וכסוג ההוצאה לכל השורות.">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5 text-base">
                <span className="font-medium">סוג הוצאה *</span>
                <select className={selectClass} value={entitlementId} onChange={(e) => setEntitlementId(e.target.value)} data-testid="import-entitlement">
                  {entitlements.length === 0 ? <option value="">אין עדיין סוגי הוצאה בקטלוג</option> : null}
                  {entitlements.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1.5 text-base">
                <span className="font-medium">מוטב ברירת מחדל</span>
                <select className={selectClass} value={defaultBeneficiary} onChange={(e) => setDefaultBeneficiary(e.target.value)}>
                  <option value="">אני (בעל/ת החשבון)</option>
                  {familyMembers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </PageSection>

          {missingRequired.length > 0 ? <p className="text-base text-attention">חסר להתאים: {missingRequired.map((f) => FIELD_LABELS[f]).join(", ")}.</p> : null}
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="lg" onClick={() => setStep(1)}>
              חזרה
            </Button>
            <Button size="lg" disabled={missingRequired.length > 0 || !entitlementId} onClick={toPreview} data-testid="import-to-preview">
              לתצוגה מקדימה
            </Button>
          </div>
        </>
      ) : null}

      {step === 3 ? (
        <>
          <PageSection title="בדיקה לפני ייבוא" description="עברנו על השורות. אפשר לתקן תאריך או סכום, ולדלג על שורות. שום דבר לא נשמר עד שתאשרו.">
            <p className="rounded-[12px] bg-card p-4 text-base ring-1 ring-border" data-testid="import-stats">
              {stats.importable} מתוך {stats.total} שורות מוכנות לייבוא, {stats.payments} תשלומים. {stats.attention > 0 ? `${stats.attention} שורות דורשות מבט.` : ""}
            </p>
            <label className="flex min-h-12 items-center gap-3 text-base">
              <input type="checkbox" className="size-6 accent-[var(--primary)]" checked={onlyAttention} onChange={(e) => setOnlyAttention(e.target.checked)} />
              להציג רק שורות שדורשות מבט
            </label>
            <ul className="flex flex-col gap-3">
              {shown.map((r) => {
                const i = rows.indexOf(r);
                const needsLook = r.issues.some((x) => x.level !== "info");
                return (
                  <li key={r.rowNumber} className={`flex flex-col gap-3 rounded-[12px] bg-card p-4 ring-1 ${needsLook ? "ring-attention/50" : "ring-border"}`} data-testid="import-row">
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        className="mt-1 size-6 shrink-0 accent-[var(--primary)]"
                        aria-label={`ייבוא שורה ${r.rowNumber}`}
                        checked={r.include}
                        onChange={(e) => patchRow(i, { include: e.target.checked })}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-base font-semibold">
                          שורה {r.rowNumber}: {r.provider || "ספק לא צוין"} {r.beneficiary ? `· ${r.beneficiary}` : ""}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          {r.description || "ללא תיאור"} · {TARGET_STATUS_LABELS[r.status]}
                          {r.requestedAgorot !== null ? (
                            <>
                              {" "}· התבקש <Money agorot={r.requestedAgorot} />
                            </>
                          ) : null}
                          {r.payments.length > 0 ? (
                            <>
                              {" "}· התקבל{" "}
                              {r.payments.map((p, k) => (
                                <span key={k}>
                                  {k > 0 ? " + " : ""}
                                  <Money agorot={p.amountAgorot} />
                                  {p.month ? ` (${formatDate(p.month).slice(3)})` : ""}
                                </span>
                              ))}
                            </>
                          ) : null}
                        </p>
                      </div>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <label className="flex flex-col gap-1 text-sm">
                        <span>תאריך</span>
                        <Input type="date" className="h-12" value={r.date ?? ""} onChange={(e) => patchRow(i, { date: e.target.value || null, include: true })} />
                      </label>
                      {r.requestedAgorot === null ? (
                        <label className="flex flex-col gap-1 text-sm">
                          <span>סכום (₪)</span>
                          <Input
                            type="number"
                            inputMode="decimal"
                            min={0}
                            step="0.01"
                            className="h-12"
                            onChange={(e) => {
                              const n = Math.round(parseFloat(e.target.value) * 100);
                              patchRow(i, { requestedAgorot: Number.isFinite(n) && n > 0 ? n : null, include: true });
                            }}
                          />
                        </label>
                      ) : null}
                    </div>
                    {r.issues.length > 0 ? (
                      <ul className="flex flex-col gap-1">
                        {r.issues.map((x, k) => (
                          <li key={k} className={`flex items-start gap-2 text-sm ${x.level === "info" ? "text-muted-foreground" : "text-attention"}`}>
                            {x.level !== "info" ? <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> : null}
                            <span>{x.messageHe}</span>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            {rows.length > shown.length ? <p className="text-sm text-muted-foreground">מוצגות {shown.length} שורות ראשונות. כל השורות המסומנות ייובאו.</p> : null}
          </PageSection>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="lg" onClick={() => setStep(2)} disabled={pending}>
              חזרה
            </Button>
            <Button size="lg" onClick={commit} disabled={pending || stats.importable === 0} data-testid="import-commit">
              {pending ? "מייבאים…" : `ייבוא ${stats.importable} שורות`}
            </Button>
          </div>
        </>
      ) : null}

      {step === 4 && summary ? (
        <PageSection title="הייבוא הסתיים" description="הנה מה שנוצר אצלכם.">
          <ul className="divide-y overflow-hidden rounded-[12px] bg-card text-base ring-1 ring-border" data-testid="import-summary">
            {[
              ["הוצאות חדשות", summary.expensesCreated],
              ["בקשות חדשות", summary.claimsCreated],
              ["תשלומים חדשים", summary.paymentsCreated],
              ["ספקים חדשים", summary.providersCreated],
              ["בני משפחה חדשים", summary.membersCreated],
              ["שורות שדולגו כי כבר קיימות", summary.duplicatesSkipped],
            ].map(([label, n]) => (
              <li key={label as string} className="flex items-center justify-between p-3">
                <span>{label}</span>
                <bdi className="font-semibold tabular-nums">{n}</bdi>
              </li>
            ))}
          </ul>
          {summary.errors.length > 0 ? (
            <div className="rounded-[12px] surface-attention-soft p-4 text-base">
              <p className="font-medium">לא הצלחנו לייבא {summary.errors.length} שורות:</p>
              <ul className="mt-1 list-disc ps-5">
                {summary.errors.slice(0, 10).map((e) => (
                  <li key={e.rowNumber}>
                    שורה {e.rowNumber}: {e.message}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button asChild size="lg">
              <Link href="/claims">
                <FileSpreadsheet aria-hidden="true" />
                לצפייה בבקשות
              </Link>
            </Button>
            <Button asChild variant="outline" size="lg">
              <Link href="/money">
                <ArrowRight className="rtl:rotate-180" aria-hidden="true" />
                לתמונת המצב הכספית
              </Link>
            </Button>
          </div>
        </PageSection>
      ) : null}
    </div>
  );
}
