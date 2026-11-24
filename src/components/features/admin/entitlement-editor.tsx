"use client";

import { useAdminReadOnly } from "./read-only";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { notify } from "@/components/shared/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { saveEntitlementAction } from "@/server/actions/admin";
import { BENEFIT_HE, CHANNEL_HE, INJURY_HE } from "./labels";
import { NativeSelect } from "./ui";

export type EditorInitial = {
  nameHe: string;
  summaryHe: string;
  eligibilityHe: string;
  eligibilityRules: Record<string, unknown>;
  requiredDocumentsHe: string[];
  howToApplyHe: string;
  submissionChannel: string | null;
  deadlineHe: string | null;
  deadlineRule: { type: string; value: unknown } | null;
  paysInMonth: number | null;
  payslipCode: string | null;
  priorApprovalRequired: boolean | null;
  notesHe: string | null;
};

const numOrNull = (s: string): number | null => (s.trim() === "" ? null : Number(s));

type Rules = {
  minPct: string;
  minPctPre: string;
  injury: string[];
  special: boolean;
  benefits: string[];
  ageMin: string;
  ageMax: string;
  notes: string;
  /** Keys the structured form does not know; preserved as-is. */
  extra: Record<string, unknown>;
};
const KNOWN = ["min_disability_percent", "min_disability_percent_pre1996", "injury_types", "requires_special_rating_100plus", "requires_benefit_types", "child_age_min", "child_age_max", "notes"];

function rulesFromObject(o: Record<string, unknown>): Rules {
  const s = (v: unknown) => (typeof v === "number" ? String(v) : "");
  return {
    minPct: s(o.min_disability_percent),
    minPctPre: s(o.min_disability_percent_pre1996),
    injury: Array.isArray(o.injury_types) ? (o.injury_types as string[]) : [],
    special: o.requires_special_rating_100plus === true,
    benefits: Array.isArray(o.requires_benefit_types) ? (o.requires_benefit_types as string[]) : [],
    ageMin: s(o.child_age_min),
    ageMax: s(o.child_age_max),
    notes: typeof o.notes === "string" ? o.notes : "",
    extra: Object.fromEntries(Object.entries(o).filter(([k]) => !KNOWN.includes(k))),
  };
}
function rulesToObject(r: Rules): Record<string, unknown> {
  const o: Record<string, unknown> = { ...r.extra };
  if (r.minPct.trim() !== "") o.min_disability_percent = Number(r.minPct);
  if (r.minPctPre.trim() !== "") o.min_disability_percent_pre1996 = Number(r.minPctPre);
  if (r.injury.length) o.injury_types = r.injury;
  if (r.special) o.requires_special_rating_100plus = true;
  if (r.benefits.length) o.requires_benefit_types = r.benefits;
  if (r.ageMin.trim() !== "") o.child_age_min = Number(r.ageMin);
  if (r.ageMax.trim() !== "") o.child_age_max = Number(r.ageMax);
  if (r.notes.trim() !== "") o.notes = r.notes;
  return o;
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-base">
      <span className="font-medium">{label}</span>
      {hint ? <span className="text-sm text-muted-foreground">{hint}</span> : null}
      {children}
    </label>
  );
}

export function EntitlementEditor({ code, initial }: { code: string; initial: EditorInitial }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const readOnly = useAdminReadOnly();
  const [v, setV] = useState(initial);
  const [rules, setRules] = useState<Rules>(() => rulesFromObject(initial.eligibilityRules));
  const [rawMode, setRawMode] = useState(false);
  const [rawRules, setRawRules] = useState("");
  const [docs, setDocs] = useState(initial.requiredDocumentsHe.join("\n"));
  const [deadlineRule, setDeadlineRule] = useState(initial.deadlineRule ? JSON.stringify(initial.deadlineRule, null, 2) : "");
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof EditorInitial>(k: K, val: EditorInitial[K]) => setV((p) => ({ ...p, [k]: val }));
  const toggle = (list: string[], x: string) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);

  function switchMode(raw: boolean) {
    setError(null);
    if (raw) {
      setRawRules(JSON.stringify(rulesToObject(rules), null, 2));
      setRawMode(true);
      return;
    }
    try {
      const parsed = JSON.parse(rawRules || "{}");
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not an object");
      setRules(rulesFromObject(parsed as Record<string, unknown>));
      setRawMode(false);
    } catch {
      setError("ה-JSON של כללי הזכאות לא תקין, ולכן אי אפשר לחזור לטופס. אפשר לתקן אותו או להישאר במצב JSON.");
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    let rulesObj: Record<string, unknown>;
    let ruleObj: unknown = null;
    try {
      rulesObj = rawMode ? JSON.parse(rawRules || "{}") : rulesToObject(rules);
    } catch {
      setError("ה-JSON של כללי הזכאות לא תקין. אפשר לתקן אותו ולנסות שוב.");
      return;
    }
    try {
      ruleObj = deadlineRule.trim() === "" ? null : JSON.parse(deadlineRule);
    } catch {
      setError("ה-JSON של כלל המועד לא תקין. אפשר לתקן אותו ולנסות שוב.");
      return;
    }
    start(async () => {
      const res = await saveEntitlementAction(code, {
        nameHe: v.nameHe,
        summaryHe: v.summaryHe,
        eligibilityHe: v.eligibilityHe,
        eligibilityRules: rulesObj,
        requiredDocumentsHe: docs.split("\n").map((l) => l.trim()).filter(Boolean),
        howToApplyHe: v.howToApplyHe,
        submissionChannel: v.submissionChannel,
        deadlineHe: v.deadlineHe ?? null,
        deadlineRule: ruleObj,
        paysInMonth: v.paysInMonth,
        payslipCode: v.payslipCode && v.payslipCode.trim() ? v.payslipCode.trim() : null,
        priorApprovalRequired: v.priorApprovalRequired,
        notesHe: v.notesHe ?? null,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      notify.saved(res.data.changed.length ? "נשמר. האימות אופס, צריך לאמת שוב מול המקור." : "לא היו שינויים.");
      router.refresh();
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-5" aria-label="עריכת פרטי הזכות">
      <Field label="שם הזכות">
        <Input value={v.nameHe} onChange={(e) => set("nameHe", e.target.value)} required />
      </Field>
      <Field label="תקציר">
        <Textarea value={v.summaryHe} onChange={(e) => set("summaryHe", e.target.value)} />
      </Field>
      <Field label="מי זכאי (טקסט)">
        <Textarea value={v.eligibilityHe} onChange={(e) => set("eligibilityHe", e.target.value)} />
      </Field>

      <fieldset className="flex flex-col gap-4 rounded-[12px] border p-4">
        <legend className="px-1 text-base font-semibold">כללי זכאות</legend>
        <div className="flex gap-2">
          <Button type="button" variant={rawMode ? "outline" : "secondary"} onClick={() => rawMode && switchMode(false)} aria-pressed={!rawMode}>
            טופס
          </Button>
          <Button type="button" variant={rawMode ? "secondary" : "outline"} onClick={() => !rawMode && switchMode(true)} aria-pressed={rawMode}>
            JSON גולמי
          </Button>
        </div>
        {rawMode ? (
          <Field label="JSON של כללי הזכאות" hint="מפתחות מותרים: min_disability_percent, min_disability_percent_pre1996, injury_types, requires_special_rating_100plus, requires_benefit_types, child_age_min, child_age_max, notes">
            <Textarea dir="ltr" className="min-h-40 font-mono" value={rawRules} onChange={(e) => setRawRules(e.target.value)} />
          </Field>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="אחוזי נכות מינימליים">
              <Input type="number" min={0} max={100} value={rules.minPct} onChange={(e) => setRules({ ...rules, minPct: e.target.value })} />
            </Field>
            <Field label="אחוזי נכות מינימליים (לפני 1996)">
              <Input type="number" min={0} max={100} value={rules.minPctPre} onChange={(e) => setRules({ ...rules, minPctPre: e.target.value })} />
            </Field>
            <Field label="גיל ילד מינימלי">
              <Input type="number" min={0} value={rules.ageMin} onChange={(e) => setRules({ ...rules, ageMin: e.target.value })} />
            </Field>
            <Field label="גיל ילד מקסימלי">
              <Input type="number" min={0} value={rules.ageMax} onChange={(e) => setRules({ ...rules, ageMax: e.target.value })} />
            </Field>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-base font-medium">סוגי פגיעה (אחד מהם מספיק)</legend>
              {Object.entries(INJURY_HE).map(([k, label]) => (
                <label key={k} className="flex min-h-12 items-center gap-3 text-base">
                  <input type="checkbox" className="size-6" checked={rules.injury.includes(k)} onChange={() => setRules({ ...rules, injury: toggle(rules.injury, k) })} />
                  {label}
                </label>
              ))}
            </fieldset>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-base font-medium">סוגי גמלה נדרשים (אחד מהם מספיק)</legend>
              {Object.entries(BENEFIT_HE).map(([k, label]) => (
                <label key={k} className="flex min-h-12 items-center gap-3 text-base">
                  <input type="checkbox" className="size-6" checked={rules.benefits.includes(k)} onChange={() => setRules({ ...rules, benefits: toggle(rules.benefits, k) })} />
                  {label}
                </label>
              ))}
              <label className="mt-2 flex min-h-12 items-center gap-3 text-base">
                <input type="checkbox" className="size-6" checked={rules.special} onChange={(e) => setRules({ ...rules, special: e.target.checked })} />
                דירוג מיוחד של 100% ומעלה
              </label>
            </fieldset>
            <div className="sm:col-span-2">
              <Field label="הערות לכללים">
                <Textarea value={rules.notes} onChange={(e) => setRules({ ...rules, notes: e.target.value })} />
              </Field>
            </div>
            {Object.keys(rules.extra).length > 0 ? (
              <p className="text-sm text-muted-foreground sm:col-span-2">שדות נוספים שנשמרים כמו שהם: {Object.keys(rules.extra).join(", ")}</p>
            ) : null}
          </div>
        )}
      </fieldset>

      <Field label="מסמכים נדרשים" hint="מסמך אחד בכל שורה.">
        <Textarea value={docs} onChange={(e) => setDocs(e.target.value)} />
      </Field>
      <Field label="איך מגישים">
        <Textarea value={v.howToApplyHe} onChange={(e) => set("howToApplyHe", e.target.value)} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="ערוץ הגשה">
          <NativeSelect value={v.submissionChannel ?? ""} onChange={(e) => set("submissionChannel", e.target.value || null)}>
            <option value="">לא צוין</option>
            {Object.entries(CHANNEL_HE).map(([k, l]) => (
              <option key={k} value={k}>{l}</option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="נדרש אישור מראש">
          <NativeSelect
            value={v.priorApprovalRequired === null ? "" : v.priorApprovalRequired ? "yes" : "no"}
            onChange={(e) => set("priorApprovalRequired", e.target.value === "" ? null : e.target.value === "yes")}
          >
            <option value="">לא פורסם באתר הרשמי</option>
            <option value="yes">כן</option>
            <option value="no">לא</option>
          </NativeSelect>
        </Field>
        <Field label="מועד אחרון להגשה (טקסט)">
          <Input value={v.deadlineHe ?? ""} onChange={(e) => set("deadlineHe", e.target.value)} />
        </Field>
        <Field label="חודש תשלום בתלוש (1-12)" hint="רק למענק אוטומטי.">
          <Input type="number" min={1} max={12} value={v.paysInMonth ?? ""} onChange={(e) => set("paysInMonth", numOrNull(e.target.value))} />
        </Field>
        <Field label="קוד בתלוש">
          <Input value={v.payslipCode ?? ""} onChange={(e) => set("payslipCode", e.target.value)} />
        </Field>
      </div>
      <Field label="כלל מועד (JSON, לא חובה)" hint='לדוגמה: {"type":"months_after_event","value":12}. סוגים: months_after_event, fixed_date, date_range.'>
        <Textarea dir="ltr" className="font-mono" value={deadlineRule} onChange={(e) => setDeadlineRule(e.target.value)} />
      </Field>
      <Field label="הערות">
        <Textarea value={v.notesHe ?? ""} onChange={(e) => set("notesHe", e.target.value)} />
      </Field>

      {error ? (
        <p role="alert" className="rounded-lg surface-attention-soft p-3 text-base font-medium text-attention-soft-foreground">
          {error}
        </p>
      ) : null}
      <div>
        <Button type="submit" size="lg" disabled={readOnly || pending}>
          {pending ? "שומר…" : "שמירת שינויים"}
        </Button>
      </div>
    </form>
  );
}
