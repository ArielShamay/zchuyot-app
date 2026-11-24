"use client";

import { FileText, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FileDrop, FormField, formatMonth, Money, MoneyInput, notify } from "@/components/shared";
import { parsePayslipAction, savePayslipAction, type ParsedPayslip } from "@/server/actions/payslips";
import { SignedAmountInput } from "./amount-field";

type CodeOption = { code: string; label: string };
type DraftLine = { key: number; code: string; label: string; current: number | null; diff: number | null };
type Draft = { documentId: string | null; month: string; lines: DraftLine[]; total: number | null; parsed: boolean; confidence: number | null; source: "text" | "ai" | null };

type Props = { codes: CodeOption[]; existingMonths: string[] };

let keySeed = 100;
const newKey = () => ++keySeed;
const emptyLine = (): DraftLine => ({ key: newKey(), code: "", label: "", current: null, diff: null });

/**
 * Payslip intake: upload a PDF (read automatically) or type the lines. Nothing is saved until the person
 * has looked at every line and pressed "אישור ושמירה".
 */
export function PayslipIntake({ codes, existingMonths }: Props) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  async function onFiles(files: File[]) {
    const file = files[0];
    if (!file) return;
    setBusy(true);
    setNotice(null);
    try {
      const fd = new FormData();
      fd.set("file", file);
      const res = await parsePayslipAction(fd);
      if (!res.ok) {
        setNotice(res.error);
        return;
      }
      setDraft(fromParsed(res.data));
      if (res.data.needsManual) setNotice("לא הצלחנו לקרוא שורות מהקובץ. אפשר להזין אותן כאן ידנית, והקובץ נשמר אצלך.");
    } catch {
      setNotice("לא הצלחנו להעלות את הקובץ. אפשר לנסות קובץ קטן יותר או להזין את השורות ידנית.");
    } finally {
      setBusy(false);
    }
  }

  if (draft) return <ReviewForm draft={draft} setDraft={setDraft} codes={codes} existingMonths={existingMonths} notice={notice} onCancel={() => { setDraft(null); setNotice(null); }} />;

  return (
    <div className="flex flex-col gap-4 rounded-[12px] bg-card p-4 ring-1 ring-border" data-testid="payslip-intake">
      <h2 className="text-lg font-bold text-brand-ink">הוספת תלוש</h2>
      <FileDrop onFiles={onFiles} accept="application/pdf" downscale={false} maxSizeMB={4} disabled={busy} title={busy ? "קורא את התלוש…" : "העלאת תלוש PDF"} hint="קובץ PDF של תלוש התגמולים, עד 4MB. נקרא אצלנו, ואת השורות תאשרו לפני שמירה." />
      {notice ? (
        <p role="alert" className="rounded-lg surface-attention-soft px-3 py-2 text-base text-attention-soft-foreground">
          {notice}
        </p>
      ) : null}
      <div className="flex items-center gap-3 text-sm text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        או
        <span className="h-px flex-1 bg-border" />
      </div>
      <Button variant="outline" size="lg" onClick={() => setDraft({ documentId: null, month: "", lines: [emptyLine()], total: null, parsed: false, confidence: null, source: null })} className="self-start">
        <FileText aria-hidden="true" />
        הזנת שורות ידנית
      </Button>
    </div>
  );
}

function fromParsed(p: ParsedPayslip): Draft {
  return {
    documentId: p.documentId,
    month: p.month ?? "",
    lines: p.lines.length ? p.lines.map((l) => ({ key: newKey(), code: l.code, label: l.label, current: l.currentAgorot, diff: l.diffAgorot || null })) : [emptyLine()],
    total: p.bankTransferAgorot,
    parsed: !p.needsManual,
    confidence: p.needsManual ? null : p.confidence,
    source: p.needsManual ? null : p.source,
  };
}

function ReviewForm({ draft, setDraft, codes, existingMonths, notice, onCancel }: { draft: Draft; setDraft: (d: Draft) => void; codes: CodeOption[]; existingMonths: string[]; notice: string | null; onCancel: () => void }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const setLine = (key: number, patch: Partial<DraftLine>) => setDraft({ ...draft, lines: draft.lines.map((l) => (l.key === key ? { ...l, ...patch } : l)) });
  const replaces = draft.month && existingMonths.includes(draft.month);
  const sumCurrent = draft.lines.reduce((s, l) => s + (l.current ?? 0), 0);

  function save() {
    const lines = draft.lines.filter((l) => l.label.trim() || l.current !== null);
    if (!/^\d{4}-\d{2}$/.test(draft.month)) return setError("כדאי לבחור את חודש התלוש.");
    if (lines.length === 0) return setError("כדאי להשאיר לפחות שורה אחת.");
    if (lines.some((l) => !l.label.trim() || l.current === null)) return setError("לכל שורה צריך נושא וסכום (אפשר 0).");
    setError(null);
    startTransition(async () => {
      const res = await savePayslipAction({
        month: draft.month,
        documentId: draft.documentId,
        parsed: draft.parsed,
        totalAgorot: draft.total,
        lines: lines.map((l) => ({ code: l.code || null, label: l.label.trim(), currentAgorot: l.current as number, diffAgorot: l.diff ?? 0 })),
      });
      if (res.ok) {
        notify.saved("התלוש נשמר ✓");
        router.push(`/money/payslips/${res.data.id}`);
      } else setError(res.error);
    });
  }

  const confidenceText =
    draft.confidence === null
      ? null
      : draft.confidence >= 0.7
        ? "קראנו את התלוש. כדאי לעבור על השורות ולוודא שהן נכונות."
        : "לא הכול ברור לנו בקריאה האוטומטית, אז כדאי לעבור על כל שורה ולתקן לפי התלוש.";

  return (
    <div className="flex flex-col gap-5" data-testid="payslip-review">
      <div>
        <h2 className="text-xl font-bold text-brand-ink">בדיקת שורות התלוש</h2>
        {confidenceText ? <p className="text-base text-muted-foreground">{confidenceText}{draft.source === "ai" ? " (נקרא בעזרת בינה מלאכותית)" : ""}</p> : <p className="text-base text-muted-foreground">מזינים את השורות כפי שהן מופיעות בתלוש.</p>}
        <p className="text-base text-muted-foreground">שום דבר לא נשמר עד שתאשרו.</p>
      </div>
      {notice ? <p className="rounded-lg surface-attention-soft px-3 py-2 text-base text-attention-soft-foreground">{notice}</p> : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="חודש התלוש" required>
          {(p) => <Input {...p} type="month" value={draft.month} onChange={(e) => setDraft({ ...draft, month: e.target.value })} />}
        </FormField>
        <FormField label="העברה לבנק (סה״כ)" description="כמו שמופיע בתלוש, אם רוצים." showOptional>
          {(p) => <MoneyInput {...p} value={draft.total} onValueChange={(v) => setDraft({ ...draft, total: v })} />}
        </FormField>
      </div>
      {replaces ? <p className="rounded-lg bg-muted px-3 py-2 text-base">כבר שמור תלוש של {formatMonth(`${draft.month}-01`)}. שמירה תחליף את השורות שלו ותאפס את ההתאמות.</p> : null}

      <ol className="flex flex-col gap-4" aria-label="שורות התלוש">
        {draft.lines.map((l, idx) => {
          const known = codes.some((c) => c.code === l.code);
          return (
            <li key={l.key} className="flex flex-col gap-3 rounded-[12px] bg-card p-4 ring-1 ring-border" data-testid="payslip-line-edit">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-bold text-brand-ink">שורה {idx + 1}</h3>
                {draft.lines.length > 1 ? (
                  <Button variant="ghost" size="sm" onClick={() => setDraft({ ...draft, lines: draft.lines.filter((x) => x.key !== l.key) })} aria-label={`הסרת שורה ${idx + 1}`}>
                    <Trash2 aria-hidden="true" />
                    הסרה
                  </Button>
                ) : null}
              </div>
              <FormField label="קוד">
                {(p) => (
                  <select
                    {...p}
                    value={l.code}
                    onChange={(e) => {
                      const c = codes.find((x) => x.code === e.target.value);
                      setLine(l.key, { code: e.target.value, label: l.label.trim() ? l.label : (c?.label ?? l.label) });
                    }}
                    className="h-12 w-full rounded-xl border border-input bg-field px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    <option value="">ללא קוד / אחר</option>
                    {l.code && !known ? <option value={l.code}>{l.code}</option> : null}
                    {codes.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code} · {c.label}
                      </option>
                    ))}
                  </select>
                )}
              </FormField>
              <FormField label="נושא" required>
                {(p) => <Input {...p} value={l.label} onChange={(e) => setLine(l.key, { label: e.target.value })} maxLength={200} />}
              </FormField>
              <div className="grid gap-3 sm:grid-cols-2">
                <FormField label="שוטף" description="הסכום לחודש הזה" required>
                  {(p) => <SignedAmountInput {...p} value={l.current} onValueChange={(v) => setLine(l.key, { current: v })} />}
                </FormField>
                <FormField label="הפרשים" description="תוספת או ניכוי מחודשים קודמים" showOptional>
                  {(p) => <SignedAmountInput {...p} value={l.diff} onValueChange={(v) => setLine(l.key, { diff: v })} />}
                </FormField>
              </div>
            </li>
          );
        })}
      </ol>
      <Button variant="outline" size="lg" className="self-start" onClick={() => setDraft({ ...draft, lines: [...draft.lines, emptyLine()] })}>
        <Plus aria-hidden="true" />
        הוספת שורה
      </Button>

      <p className="text-base text-muted-foreground">
        סך השוטף בשורות: <Money agorot={sumCurrent} />
      </p>
      {error ? (
        <p role="alert" className="rounded-lg surface-attention-soft px-3 py-2 text-base text-attention-soft-foreground">
          {error}
        </p>
      ) : null}
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button size="lg" onClick={save} disabled={pending}>
          {pending ? "שומר…" : "אישור ושמירה"}
        </Button>
        <Button variant="ghost" size="lg" onClick={onCancel} disabled={pending}>
          ביטול
        </Button>
      </div>
    </div>
  );
}
