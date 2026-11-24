"use client";

import { CircleCheck, FileText, Loader2, PenLine, Plus, Sparkles, Split } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  CameraCapture,
  FileDrop,
  Money,
  notify,
  ProgressSteps,
  StickyActionBar,
  UnknownAmount,
  formatMonth,
} from "@/components/shared";
import type { ActionResult } from "@/lib/action-result";
import { createReceiptAction, runReceiptOcrAction, type CreatedReceiptItem, type CreateReceiptData } from "@/server/actions/receipts";
import type { UploadOutcome, DocumentSummary } from "@/server/actions/upload-core";
import { DuplicateDialog } from "./duplicate-dialog";
import { prefillFromExtraction } from "./ocr-prefill";
import { QuickAddPersonDialog, QuickAddProviderDialog } from "./quick-add";
import { ReceiptFields, validateDraft, type DraftErrors } from "./receipt-fields";
import { SplitSection, splitSum, type SplitRow } from "./split-section";
import { UNIT_LABELS, type MemberOpt, type ProviderOpt, type ReceiptDraft, type ReceiptFormData } from "./types";

type Step = "capture" | "details" | "done";
type OcrState = { state: "idle" } | { state: "running" } | { state: "done"; filled: string[] } | { state: "unavailable"; message: string };

type Props = {
  data: ReceiptFormData;
  /** Today as ISO date (server-provided, keeps SSR and the first client render identical). */
  today: string;
  canWrite: boolean;
};

const STEP_LABELS = ["הקבלה", "בדיקה ושמירה", "סיום"];

function initialDraft(data: ReceiptFormData, today: string): ReceiptDraft {
  const recent = data.recentProviderId && data.providers.some((p) => p.id === data.recentProviderId) ? data.recentProviderId : null;
  const providerId = recent ?? (data.providers.length === 1 ? data.providers[0].id : null);
  const base: ReceiptDraft = {
    providerId,
    memberId: null,
    entitlementId: null,
    serviceDate: today,
    periodMonth: "",
    units: 1,
    sessionDates: [],
    amountAgorot: null,
    vatIncluded: true,
    receiptNumber: "",
    notes: "",
  };
  return { ...base, ...defaultsForProvider(data, data.providers, data.members, providerId, new Set()) };
}

/** Smart defaults when a provider is chosen: beneficiary and entitlement from history, then from the provider card. */
function defaultsForProvider(
  data: Pick<ReceiptFormData, "history">,
  providers: ProviderOpt[],
  members: MemberOpt[],
  providerId: string | null,
  touched: ReadonlySet<keyof ReceiptDraft>,
): Partial<ReceiptDraft> {
  const patch: Partial<ReceiptDraft> = {};
  const provider = providers.find((p) => p.id === providerId);
  const hist = providerId ? data.history[providerId] : undefined;
  if (!touched.has("memberId")) {
    const self = members.find((m) => m.relation === "self");
    const histMember = hist?.memberId && members.some((m) => m.id === hist.memberId) ? hist.memberId : null;
    patch.memberId = histMember ?? (members.length === 1 ? members[0].id : (self?.id ?? null));
  }
  if (!touched.has("entitlementId")) patch.entitlementId = hist?.entitlementId ?? provider?.entitlementId ?? null;
  return patch;
}

export function NewReceiptFlow({ data, today, canWrite }: Props) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("capture");
  const [providers, setProviders] = useState<ProviderOpt[]>(data.providers);
  const [members, setMembers] = useState<MemberOpt[]>(data.members);
  const [draft, setDraft] = useState<ReceiptDraft>(() => initialDraft(data, today));
  const touched = useRef<Set<keyof ReceiptDraft>>(new Set());
  const providersRef = useRef(providers);
  const membersRef = useRef(members);
  useEffect(() => {
    providersRef.current = providers;
    membersRef.current = members;
  }, [providers, members]);

  const [doc, setDoc] = useState<DocumentSummary | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [fileDup, setFileDup] = useState<{ expenseId: string; file: File } | null>(null);
  const [ocr, setOcr] = useState<OcrState>({ state: "idle" });
  const ocrRaw = useRef<Record<string, unknown> | null>(null);
  const [suggestedProvider, setSuggestedProvider] = useState<string | null>(null);

  const [split, setSplit] = useState(false);
  const [rows, setRows] = useState<SplitRow[]>([]);
  const [errors, setErrors] = useState<DraftErrors>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [dataDup, setDataDup] = useState<string | null>(null);
  const [result, setResult] = useState<Extract<CreateReceiptData, { status: "created" }> | null>(null);

  const [addProvider, setAddProvider] = useState<{ open: boolean; typed: string }>({ open: false, typed: "" });
  const [addPerson, setAddPerson] = useState<{ open: boolean; typed: string }>({ open: false, typed: "" });

  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, [step]);

  const entitlement = data.entitlements.find((e) => e.id === draft.entitlementId) ?? null;
  const unit = entitlement?.unit ?? "single";

  // ---------- draft helpers ----------
  const change = (patch: Partial<ReceiptDraft>) => {
    for (const k of Object.keys(patch) as (keyof ReceiptDraft)[]) touched.current.add(k);
    setDraft((d) => {
      const next = { ...d, ...patch };
      // Typing session dates raises the count; the count never drops below the dates entered.
      if (patch.sessionDates) next.units = Math.max(next.units, patch.sessionDates.filter(Boolean).length);
      return next;
    });
    setErrors((e) => {
      const copy = { ...e };
      for (const k of Object.keys(patch) as (keyof ReceiptDraft)[]) delete copy[k];
      return copy;
    });
  };

  const selectProvider = (id: string | null, extra: ProviderOpt[] = []) => {
    touched.current.add("providerId");
    const list = [...providersRef.current, ...extra];
    setDraft((d) => ({ ...d, providerId: id, ...defaultsForProvider(data, list, membersRef.current, id, touched.current) }));
    setErrors((e) => ({ ...e, providerId: undefined, memberId: undefined, entitlementId: undefined }));
  };

  // ---------- upload + OCR ----------
  async function runOcr(documentId: string) {
    setOcr({ state: "running" });
    try {
      const res = await runReceiptOcrAction({ documentId });
      if (!res.ok) return setOcr({ state: "unavailable", message: res.error });
      if (!res.data.available) return setOcr({ state: "unavailable", message: res.data.message });
      const ex = res.data.extraction;
      const { patch, newProviderName, filled } = prefillFromExtraction(ex, {
        providers: providersRef.current,
        members: membersRef.current,
        untouched: (k) => !touched.current.has(k),
      });
      const { raw_text: _raw, ...compact } = ex;
      void _raw;
      ocrRaw.current = { source: "ocr", extraction: compact };
      setDraft((d) => {
        const next = { ...d, ...patch };
        // A recognised provider brings its own smart defaults (unless the person already chose those).
        if (patch.providerId) Object.assign(next, defaultsForProvider(data, providersRef.current, membersRef.current, patch.providerId, touched.current), patch.memberId ? { memberId: patch.memberId } : {});
        return next;
      });
      setSuggestedProvider(newProviderName && !patch.providerId ? newProviderName : null);
      setOcr({ state: "done", filled });
    } catch {
      setOcr({ state: "unavailable", message: "לא הצלחנו לקרוא את הקבלה אוטומטית. אפשר למלא את הפרטים בעצמך." });
    }
  }

  async function upload(file: File, allowDuplicateFile = false) {
    setUploading(true);
    setUploadError(null);
    try {
      const fd = new FormData();
      fd.set("file", file);
      fd.set("kind", "receipt");
      if (allowDuplicateFile) fd.set("allowDuplicateFile", "1");
      const res = await fetch("/documents/upload", { method: "POST", body: fd });
      let json: ActionResult<UploadOutcome> | null = null;
      try {
        json = (await res.json()) as ActionResult<UploadOutcome>;
      } catch {
        json = null;
      }
      if (!json && res.status === 413) return setUploadError("הקובץ גדול מדי. אפשר לצלם שוב באיכות נמוכה יותר או לבחור קובץ קטן יותר.");
      if (!json && (res.status === 403 || res.status === 411)) return setUploadError("לא הצלחנו להעלות את הקובץ. אפשר לרענן את העמוד ולנסות שוב.");
      if (!json || !json.ok) {
        setUploadError(json && !json.ok ? json.error : "לא הצלחנו להעלות את הקובץ. אפשר לנסות שוב או להזין ידנית.");
        return;
      }
      if (json.data.status === "duplicate") {
        setFileDup({ expenseId: json.data.expenseId, file });
        return;
      }
      setDoc(json.data.document);
      setStep("details");
      void runOcr(json.data.document.id);
    } catch {
      setUploadError("לא הצלחנו להעלות את הקובץ. בדקו את החיבור ואפשר לנסות שוב, או להזין ידנית.");
    } finally {
      setUploading(false);
    }
  }

  function startManual() {
    setDoc(null);
    setOcr({ state: "idle" });
    setStep("details");
  }

  // ---------- save ----------
  async function save(allowDuplicate = false) {
    if (saving) return;
    const e = validateDraft(draft, { split });
    let payloadRows: { familyMemberId: string; amountPaidAgorot: number; units: number }[] = [];
    if (split) {
      const total = draft.amountAgorot ?? 0;
      if (rows.length === 0) e.split = "כדאי לסמן לפחות בן משפחה אחד.";
      else if (rows.some((r) => !r.amountAgorot || r.amountAgorot <= 0)) e.split = "כדאי להזין סכום לכל אחד מהנבחרים.";
      else if (splitSum(rows) !== total) e.split = "הסכומים צריכים להסתכם בסכום הקבלה הכולל.";
      payloadRows = rows.map((r) => ({ familyMemberId: r.memberId, amountPaidAgorot: r.amountAgorot ?? 0, units: unit === "single" ? 1 : r.units }));
    } else if (draft.memberId && draft.amountAgorot) {
      payloadRows = [{ familyMemberId: draft.memberId, amountPaidAgorot: draft.amountAgorot, units: unit === "single" ? 1 : draft.units }];
    }
    if (Object.keys(e).length > 0) {
      setErrors(e);
      setSaveError("חסר עוד פרט קטן כדי לשמור. סימנו לך מה.");
      return;
    }
    setErrors({});
    setSaveError(null);
    setSaving(true);
    try {
      const res = await createReceiptAction({
        documentId: doc?.id ?? null,
        providerId: draft.providerId as string,
        entitlementId: draft.entitlementId as string,
        serviceDate: draft.serviceDate,
        periodMonth: unit === "month" && draft.periodMonth ? draft.periodMonth : null,
        sessionDates: unit === "session" ? draft.sessionDates.filter(Boolean) : [],
        vatIncluded: draft.vatIncluded,
        receiptNumber: draft.receiptNumber,
        notes: draft.notes,
        rows: payloadRows,
        allowDuplicate,
        ocr: ocrRaw.current,
      });
      if (!res.ok) return setSaveError(res.error);
      if (res.data.status === "duplicate") return setDataDup(res.data.existingId);
      setResult(res.data);
      setStep("done");
      notify.saved("הקבלה נשמרה ✓");
    } catch {
      setSaveError("לא הצלחנו לשמור. אפשר לנסות שוב.");
    } finally {
      setSaving(false);
    }
  }

  function reset() {
    touched.current = new Set();
    ocrRaw.current = null;
    setDraft(initialDraft({ ...data, providers, members }, today));
    setDoc(null);
    setOcr({ state: "idle" });
    setSuggestedProvider(null);
    setSplit(false);
    setRows([]);
    setErrors({});
    setSaveError(null);
    setUploadError(null);
    setResult(null);
    setStep("capture");
  }

  if (!canWrite) {
    return (
      <p role="status" className="rounded-xl surface-accent px-4 py-4 text-base text-accent-foreground">
        יש לך הרשאת צפייה בלבד, ולכן אי אפשר להוסיף קבלות. אפשר לבקש מבעל משק הבית הרשאת עריכה.
      </p>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <ProgressSteps current={step === "capture" ? 1 : step === "details" ? 2 : 3} total={3} labels={STEP_LABELS} />

      {step === "capture" ? (
        <section aria-labelledby="capture-heading" className="flex flex-col gap-5">
          <div>
            <h2 id="capture-heading" ref={headingRef} tabIndex={-1} className="text-xl font-bold text-brand-ink outline-none">
              צילום או העלאת הקבלה
            </h2>
            <p className="mt-1 text-base text-muted-foreground">נקרא את הפרטים בשבילך, ואת תבדקו הכול במסך אחד לפני השמירה.</p>
          </div>

          {uploading ? (
            <div role="status" className="flex items-center justify-center gap-3 rounded-xl bg-card px-4 py-10 text-lg ring-1 ring-border">
              <Loader2 className="size-6 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              מעלה את הקובץ…
            </div>
          ) : (
            <>
              <div className="md:hidden">
                <CameraCapture onCapture={(f) => void upload(f)} />
              </div>
              <FileDrop
                title="בחירת קובץ מהמכשיר"
                hint="תמונה או PDF, עד 15MB. אפשר גם לגרור לכאן."
                onFiles={(files) => files[0] && void upload(files[0])}
              />
              <div className="text-center">
                <Button type="button" variant="ghost" size="lg" onClick={startManual}>
                  <PenLine aria-hidden="true" />
                  הזנה ידנית בלי קובץ
                </Button>
              </div>
            </>
          )}

          {uploadError ? (
            <p role="alert" className="rounded-lg surface-attention-soft px-3 py-2 text-base font-medium text-attention-soft-foreground">
              {uploadError}
            </p>
          ) : null}
        </section>
      ) : null}

      {step === "details" ? (
        <section aria-labelledby="details-heading" className="flex flex-col gap-5">
          <div>
            <h2 id="details-heading" ref={headingRef} tabIndex={-1} className="text-xl font-bold text-brand-ink outline-none">
              בדיקה אחרונה לפני שמירה
            </h2>
            <p className="mt-1 text-base text-muted-foreground">אפשר לשנות כל שדה בנגיעה.</p>
          </div>

          {doc ? (
            <div className="flex items-center gap-3 rounded-xl bg-card p-3 ring-1 ring-border">
              {doc.mime.startsWith("image/") ? (
                // eslint-disable-next-line @next/next/no-img-element -- authenticated same-origin file route
                <img src={`/api/files/${doc.id}`} alt="תצוגה מקדימה של הקבלה" className="size-20 shrink-0 rounded-lg bg-muted object-cover" />
              ) : (
                <span className="flex size-20 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                  <FileText className="size-8" aria-hidden="true" />
                </span>
              )}
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <p className="truncate text-base font-medium">{doc.originalName ?? "הקבלה שהעלית"}</p>
                <div className="flex flex-wrap gap-x-3">
                  <a href={`/api/files/${doc.id}`} target="_blank" rel="noreferrer" className="text-base font-medium text-primary underline underline-offset-4">
                    פתיחה
                  </a>
                  <button
                    type="button"
                    className="text-base font-medium text-primary underline underline-offset-4"
                    onClick={() => {
                      setDoc(null);
                      setOcr({ state: "idle" });
                      setStep("capture");
                    }}
                  >
                    החלפת קובץ
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          <OcrStatus ocr={ocr} />

          {suggestedProvider ? (
            <div className="flex flex-col gap-2 rounded-xl surface-accent p-3 text-accent-foreground">
              <p className="text-base">
                בקבלה מופיע הספק &quot;{suggestedProvider}&quot;, והוא עוד לא ברשימה שלך.
              </p>
              <Button
                type="button"
                variant="outline"
                className="w-fit"
                onClick={() => {
                  setAddProvider({ open: true, typed: suggestedProvider });
                  setSuggestedProvider(null);
                }}
              >
                <Plus aria-hidden="true" />
                הוספת הספק
              </Button>
            </div>
          ) : null}

          <ReceiptFields
            draft={draft}
            onChange={change}
            onProviderChange={(id) => selectProvider(id)}
            providers={providers}
            members={members}
            entitlements={data.entitlements}
            approvals={data.approvals}
            errors={errors}
            split={split}
            referenceYear={Number(today.slice(0, 4))}
            today={today}
            onAddProvider={(typed) => setAddProvider({ open: true, typed })}
            onAddPerson={(typed) => setAddPerson({ open: true, typed })}
          />

          {members.length > 1 ? (
            <div className="flex flex-col gap-3">
              <div className="flex min-h-14 items-center justify-between gap-3 rounded-xl bg-card px-4 py-2 ring-1 ring-border">
                <label htmlFor="split-toggle" className="flex flex-1 items-start gap-3 text-base">
                  <Split className="mt-1 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span>
                    <span className="font-medium">הקבלה על כמה בני משפחה</span>
                    <span className="block text-sm text-muted-foreground">נפצל אותה לכמה הוצאות, אחת לכל אחד.</span>
                  </span>
                </label>
                <Switch
                  id="split-toggle"
                  checked={split}
                  onCheckedChange={(on) => {
                    setSplit(on);
                    setErrors((er) => ({ ...er, split: undefined }));
                    if (on && rows.length === 0 && draft.memberId) setRows([{ memberId: draft.memberId, amountAgorot: draft.amountAgorot, units: draft.units }]);
                  }}
                />
              </div>
              {split ? (
                <SplitSection
                  members={members}
                  rows={rows}
                  onRowsChange={setRows}
                  total={draft.amountAgorot}
                  unitNoun={unit === "single" ? null : UNIT_LABELS[unit].noun}
                  error={errors.split}
                />
              ) : null}
            </div>
          ) : null}

          {saveError ? (
            <p role="alert" className="rounded-lg surface-attention-soft px-3 py-2 text-base font-medium text-attention-soft-foreground">
              {saveError}
            </p>
          ) : null}

          <StickyActionBar>
            <Button type="button" size="lg" disabled={saving} onClick={() => void save(false)}>
              {saving ? "שומר…" : "שמירת הקבלה"}
            </Button>
          </StickyActionBar>
        </section>
      ) : null}

      {step === "done" && result ? <DoneStep result={result} onAnother={reset} /> : null}

      <DuplicateDialog
        open={fileDup !== null}
        onOpenChange={(o) => !o && setFileDup(null)}
        description="הקובץ הזה כבר הועלה והוא שייך לקבלה שנשמרה. אפשר לפתוח את הקבלה הקיימת, או להמשיך אם זו קבלה אחרת."
        continueLabel="זו קבלה אחרת"
        onOpen={() => fileDup && router.push(`/receipts/${fileDup.expenseId}`)}
        onContinue={() => {
          const f = fileDup?.file;
          setFileDup(null);
          if (f) void upload(f, true);
        }}
      />
      <DuplicateDialog
        open={dataDup !== null}
        onOpenChange={(o) => !o && setDataDup(null)}
        description="יש כבר קבלה עם אותו ספק, אותו תאריך, אותו סכום ואותו מוטב. אפשר לפתוח אותה, או לשמור גם את זו אם הן באמת שתי קבלות."
        continueLabel="זו קבלה אחרת, לשמור"
        onOpen={() => dataDup && router.push(`/receipts/${dataDup}`)}
        onContinue={() => {
          setDataDup(null);
          void save(true);
        }}
      />

      <QuickAddProviderDialog
        open={addProvider.open}
        onOpenChange={(open) => setAddProvider((s) => ({ ...s, open }))}
        initialName={addProvider.typed}
        entitlements={data.entitlements}
        onCreated={(p) => {
          const opt: ProviderOpt = { id: p.id, name: p.name, kind: p.kind, subcategory: p.subcategory, entitlementId: p.entitlementId, businessNumber: null, chargesVat: p.chargesVat };
          setProviders((list) => [...list, opt]);
          selectProvider(p.id, [opt]);
          notify.success(`הספק "${p.name}" נוסף`);
        }}
      />
      <QuickAddPersonDialog
        open={addPerson.open}
        onOpenChange={(open) => setAddPerson((s) => ({ ...s, open }))}
        initialName={addPerson.typed}
        onCreated={(m) => {
          setMembers((list) => [...list, { id: m.id, name: m.name, relation: m.relation }]);
          change({ memberId: m.id });
          notify.success(`${m.name} נוסף/ה למשפחה`);
        }}
      />
    </div>
  );
}

function OcrStatus({ ocr }: { ocr: OcrState }) {
  if (ocr.state === "idle") return null;
  return (
    <div role="status" aria-live="polite" className="flex items-start gap-3 rounded-xl bg-card px-4 py-3 text-base ring-1 ring-border">
      {ocr.state === "running" ? (
        <>
          <Loader2 className="mt-0.5 size-5 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" />
          <p>קורא את הקבלה… אפשר להתחיל למלא, ונשלים מה שנזהה.</p>
        </>
      ) : ocr.state === "done" ? (
        <>
          <Sparkles className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
          <p>
            {ocr.filled.length > 0
              ? `מילאנו בשבילך: ${[...new Set(ocr.filled)].join(", ")}. כדאי לעבור על הפרטים.`
              : "קראנו את הקבלה, אבל לא זיהינו פרטים בטוחים. אפשר למלא בעצמך."}
          </p>
        </>
      ) : (
        <p className="text-muted-foreground">{ocr.message}</p>
      )}
    </div>
  );
}

function DoneStep({ result, onAnother }: { result: Extract<CreateReceiptData, { status: "created" }>; onAnother: () => void }) {
  const known = result.items.every((i) => i.expectedRefundAgorot !== null);
  const total = known ? result.items.reduce((s, i) => s + (i.expectedRefundAgorot ?? 0), 0) : null;
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus(), []);
  return (
    <section aria-labelledby="done-heading" className="flex flex-col gap-5">
      <div className="flex flex-col items-center gap-3 text-center">
        <span className="flex size-16 items-center justify-center rounded-full surface-success-soft text-success">
          <CircleCheck className="size-9" aria-hidden="true" />
        </span>
        <h2 id="done-heading" ref={headingRef} tabIndex={-1} className="text-2xl font-bold outline-none">
          הקבלה נשמרה
        </h2>
        <p className="text-lg">
          צפוי לחזור: {total !== null ? <Money agorot={total} className="font-bold" /> : <UnknownAmount />}
        </p>
      </div>

      <ul className="flex flex-col gap-3">
        {result.items.map((item) => (
          <ItemCard key={item.id} item={item} showName={result.items.length > 1} />
        ))}
      </ul>

      <p className="rounded-xl surface-accent px-4 py-3 text-base text-accent-foreground">
        הקבלה נוספה לסל ההגשה של {formatMonth(result.month)} אצל {result.providerName}.{" "}
        <Link href="/submissions" className="font-medium underline underline-offset-4">
          לסל ההגשה
        </Link>
      </p>

      <div className="flex flex-col gap-2 sm:flex-row-reverse">
        <Button type="button" size="lg" onClick={onAnother}>
          <Plus aria-hidden="true" />
          קבלה נוספת
        </Button>
        <Button asChild variant="outline" size="lg">
          <Link href="/">לבית</Link>
        </Button>
        {result.items.length === 1 ? (
          <Button asChild variant="ghost" size="lg">
            <Link href={`/receipts/${result.items[0].id}`}>לפרטי הקבלה</Link>
          </Button>
        ) : (
          <Button asChild variant="ghost" size="lg">
            <Link href="/receipts">לכל הקבלות</Link>
          </Button>
        )}
      </div>
    </section>
  );
}

function ItemCard({ item, showName }: { item: CreatedReceiptItem; showName: boolean }) {
  return (
    <li className="flex flex-col gap-1 rounded-xl bg-card p-4 ring-1 ring-border">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-base font-medium">{showName ? item.memberName : "שולם"}</p>
        <Money agorot={item.amountPaidAgorot} className="text-lg font-bold text-brand-navy" />
      </div>
      <p className="flex items-center justify-between gap-3 text-base">
        <span className="text-muted-foreground">צפוי לחזור</span>
        {item.expectedRefundAgorot !== null ? <Money agorot={item.expectedRefundAgorot} className="font-bold text-brand-navy" /> : <UnknownAmount />}
      </p>
      {item.explanationHe ? <p className="text-sm text-muted-foreground">{item.explanationHe}</p> : null}
    </li>
  );
}
