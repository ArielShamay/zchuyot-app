"use client";

import { CircleCheck, FileText, Loader2, Plus, Send, Split } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  CameraCapture,
  FileDrop,
  FormField,
  Money,
  notify,
  SegmentedChoice,
  StickyActionBar,
  UnknownAmount,
  formatMonth,
} from "@/components/shared";
import { Input } from "@/components/ui/input";
import type { ActionResult } from "@/lib/action-result";
import { createReceiptAction, type CreatedReceiptItem, type CreateReceiptData } from "@/server/actions/receipts";
import type { UploadOutcome, DocumentSummary } from "@/server/actions/upload-core";
import { DuplicateDialog } from "./duplicate-dialog";
import { QuickAddPersonDialog, QuickAddProviderDialog } from "./quick-add";
import { ReceiptFields, validateDraft, type DraftErrors } from "./receipt-fields";
import { SplitSection, splitSum, type SplitRow } from "./split-section";
import { UNIT_LABELS, type MemberOpt, type ProviderOpt, type ReceiptDraft, type ReceiptFormData } from "./types";

type Step = "details" | "done";

type Props = {
  data: ReceiptFormData;
  /** Today as ISO date (server-provided, keeps SSR and the first client render identical). */
  today: string;
  canWrite: boolean;
};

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
  const [step, setStep] = useState<Step>("details");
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
  const [submitted, setSubmitted] = useState<"no" | "yes">("no");
  const [reference, setReference] = useState("");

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

  // ---------- optional file ----------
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
    } catch {
      setUploadError("לא הצלחנו להעלות את הקובץ. בדקו את החיבור ואפשר לנסות שוב, או להזין ידנית.");
    } finally {
      setUploading(false);
    }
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
        ocr: null,
        alreadySubmitted: submitted === "yes",
        modReferenceNumber: submitted === "yes" ? reference : "",
      });
      if (!res.ok) return setSaveError(res.error);
      if (res.data.status === "duplicate") return setDataDup(res.data.existingId);
      setResult(res.data);
      setStep("done");
      notify.saved(submitted === "yes" ? "נרשם כהוגש ✓" : "נשמר ✓");
    } catch {
      setSaveError("לא הצלחנו לשמור. אפשר לנסות שוב.");
    } finally {
      setSaving(false);
    }
  }

  function reset() {
    touched.current = new Set();
    setDraft(initialDraft({ ...data, providers, members }, today));
    setDoc(null);
    setSubmitted("no");
    setReference("");
    setSplit(false);
    setRows([]);
    setErrors({});
    setSaveError(null);
    setUploadError(null);
    setResult(null);
    setStep("details");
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
      {step === "details" ? (
        <section aria-labelledby="details-heading" className="flex flex-col gap-5">
          <div>
            <h2 id="details-heading" ref={headingRef} tabIndex={-1} className="text-xl font-bold text-brand-ink outline-none">
              מה עשית?
            </h2>
            <p className="mt-1 text-base text-muted-foreground">חמישה פרטים וזהו: על מה, עבור מי, ספק, תאריך וסכום.</p>
          </div>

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
            afterMember={
              members.length > 1 ? (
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
              ) : null
            }
          />

          <AttachFile
            doc={doc}
            uploading={uploading}
            error={uploadError}
            onFile={(f) => void upload(f)}
            onRemove={() => setDoc(null)}
          />

          <div className="flex flex-col gap-3 rounded-xl bg-card p-4 ring-1 ring-border" data-testid="already-submitted">
            <FormField label="כבר הגשת את זה באתר משרד הביטחון?" group>
              <SegmentedChoice
                aria-label="כבר הגשת את זה באתר משרד הביטחון?"
                value={submitted}
                onValueChange={setSubmitted}
                columns={2}
                options={[
                  { value: "no", label: "עוד לא" },
                  { value: "yes", label: "כן, הגשתי" },
                ]}
              />
            </FormField>
            {submitted === "yes" ? (
              <FormField label="מספר פנייה מהאגף" showOptional>
                {(p) => <Input {...p} value={reference} onChange={(e) => setReference(e.target.value)} maxLength={60} dir="ltr" className="text-start" />}
              </FormField>
            ) : (
              <p className="text-sm text-muted-foreground">זה יחכה ב״מחכה להגשה״, ואפשר לסמן שהגשת בכל רגע.</p>
            )}
          </div>

          {saveError ? (
            <p role="alert" className="rounded-lg surface-attention-soft px-3 py-2 text-base font-medium text-attention-soft-foreground">
              {saveError}
            </p>
          ) : null}

          <StickyActionBar>
            <Button type="button" size="lg" disabled={saving} onClick={() => void save(false)}>
              {saving ? "שומר…" : submitted === "yes" ? "שמירה כהוגש" : "שמירה"}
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

/** Optional receipt file inside the form (no automatic reading). */
function AttachFile({
  doc,
  uploading,
  error,
  onFile,
  onRemove,
}: {
  doc: DocumentSummary | null;
  uploading: boolean;
  error: string | null;
  onFile: (f: File) => void;
  onRemove: () => void;
}) {
  if (uploading) {
    return (
      <div role="status" className="flex items-center gap-3 rounded-xl bg-card px-4 py-4 text-base ring-1 ring-border">
        <Loader2 className="size-5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        מעלה את הקובץ…
      </div>
    );
  }
  if (doc) {
    return (
      <div className="flex items-center gap-3 rounded-xl bg-card p-3 ring-1 ring-border" data-testid="attached-file">
        {doc.mime.startsWith("image/") ? (
          // eslint-disable-next-line @next/next/no-img-element -- authenticated same-origin file route
          <img src={`/api/files/${doc.id}`} alt="תצוגה מקדימה של הקבלה" className="size-16 shrink-0 rounded-lg bg-muted object-cover" />
        ) : (
          <span className="flex size-16 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
            <FileText className="size-7" aria-hidden="true" />
          </span>
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <p className="truncate text-base font-medium">{doc.originalName ?? "הקבלה שצירפת"}</p>
          <div className="flex flex-wrap gap-x-3">
            <a href={`/api/files/${doc.id}`} target="_blank" rel="noreferrer" className="text-base font-medium text-primary underline underline-offset-4">
              פתיחה
            </a>
            <button type="button" className="text-base font-medium text-primary underline underline-offset-4" onClick={onRemove}>
              הסרה
            </button>
          </div>
        </div>
      </div>
    );
  }
  return (
    <details className="group rounded-xl bg-card ring-1 ring-border" data-testid="attach-file">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 px-4 text-base font-semibold">
        <span>
          צירוף קבלה <span className="font-normal text-muted-foreground">(לא חובה)</span>
        </span>
        <Plus className="size-5 transition-transform group-open:rotate-45" aria-hidden="true" />
      </summary>
      <div className="flex flex-col gap-3 px-4 pb-4">
        <div className="md:hidden">
          <CameraCapture onCapture={onFile} />
        </div>
        <FileDrop title="בחירת קובץ מהמכשיר" hint="תמונה או PDF, עד 15MB." onFiles={(files) => files[0] && onFile(files[0])} />
        {error ? (
          <p role="alert" className="rounded-lg surface-attention-soft px-3 py-2 text-base font-medium text-attention-soft-foreground">
            {error}
          </p>
        ) : null}
      </div>
    </details>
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
          {result.claimId ? "נרשם כהוגש ✓" : "נשמר ✓"}
        </h2>
        <p className="text-base text-muted-foreground" data-testid="done-serials">
          מספר {result.items.map((i) => `#${i.serial}`).join(", ")}
        </p>
        <p className="text-lg">
          צפוי לחזור: {total !== null ? <Money agorot={total} className="font-bold" /> : <UnknownAmount />}
        </p>
      </div>

      <ul className="flex flex-col gap-3">
        {result.items.map((item) => (
          <ItemCard key={item.id} item={item} showName={result.items.length > 1} />
        ))}
      </ul>

      {result.claimId ? (
        <p className="flex items-start gap-2 rounded-xl surface-accent px-4 py-3 text-base text-accent-foreground">
          <Send className="mt-1 size-4 shrink-0" aria-hidden="true" />
          <span>
            נרשמה בקשה בסטטוס &quot;הוגשה&quot;. כשהכסף ייכנס, לוחצים על הסטטוס ובוחרים &quot;שולמה&quot;.{" "}
            <Link href={`/claims/${result.claimId}`} className="font-medium underline underline-offset-4">
              לבקשה
            </Link>
          </span>
        </p>
      ) : (
        <p className="rounded-xl surface-accent px-4 py-3 text-base text-accent-foreground">
          זה מחכה להגשה ({formatMonth(result.month)}, {result.providerName}).{" "}
          <Link href="/submissions" className="font-medium underline underline-offset-4">
            למחכה להגשה
          </Link>
        </p>
      )}

      <div className="flex flex-col gap-2 sm:flex-row-reverse">
        <Button type="button" size="lg" onClick={onAnother}>
          <Plus aria-hidden="true" />
          הוספה נוספת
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
            <Link href="/receipts">למה עשיתי</Link>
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
