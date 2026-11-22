/**
 * Import wizard core: pure functions (no I/O). Generic on purpose: nothing here assumes a specific person's file.
 * Money is integer agorot. Dates are ISO "YYYY-MM-DD" strings.
 */

export const IMPORT_FIELDS = ["date", "provider", "beneficiary", "description", "requested", "received", "receivedMonth", "status", "notes"] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number];

export const FIELD_LABELS: Record<ImportField, string> = {
  date: "תאריך",
  provider: "ספק",
  beneficiary: "מוטב (בן משפחה)",
  description: "תיאור",
  requested: "סכום שהתבקש",
  received: "סכום שהתקבל",
  receivedMonth: "חודש קבלת הכסף",
  status: "סטטוס",
  notes: "הערות",
};

/** column index per field (undefined = not mapped) */
export type Mapping = Partial<Record<ImportField, number>>;
export type Cell = string | number | null;

export const TARGET_STATUSES = ["not_submitted", "submitted", "in_review", "needs_completion", "rejected", "paid"] as const;
export type TargetStatus = (typeof TARGET_STATUSES)[number];
export const TARGET_STATUS_LABELS: Record<TargetStatus, string> = {
  not_submitted: "עוד לא הוגשה",
  submitted: "הוגשה",
  in_review: "בטיפול",
  needs_completion: "נדרשת השלמה",
  rejected: "נדחתה",
  paid: "שולמה",
};

// ---------------------------------------------------------------- text helpers

export function normalizeText(v: unknown): string {
  return String(v ?? "")
    .replace(/[‎‏‪-‮]/g, "")
    .replace(/["'`״׳’“”]/g, "")
    .replace(/[()[\]:;,.\-_/\\*]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

const SYNONYMS: Record<ImportField, string[]> = {
  date: ["תאריך", "תאריך הוצאה", "תאריך קבלה", "תאריך הגשה", "תאריך שירות", "מועד", "date"],
  provider: ["ספק", "שם ספק", "מטפל", "שם המטפל", "בית עסק", "גורם מטפל", "גורם", "provider", "supplier"],
  beneficiary: ["מוטב", "שם מוטב", "ילד", "שם הילד", "עבור", "למי", "בן משפחה", "beneficiary", "patient"],
  description: ["תיאור", "פירוט", "סוג", "סוג הוצאה", "מהות", "נושא", "הוצאה", "בקשה", "description"],
  requested: ["ביקשתי", "סכום שהתבקש", "סכום מבוקש", "מבוקש", "התבקש", "סכום", "שולם", "סכום ששולם", "סכום הקבלה", "requested", "amount"],
  received: ["התקבל", "סכום שהתקבל", "הוחזר", "סכום שהוחזר", "החזר", "שולם בפועל", "received", "refund"],
  receivedMonth: ["חודש קבלה", "חודש תשלום", "חודש התקבל", "חודש החזר", "חודש תלוש", "תלוש", "נכנס בחודש", "חודש"],
  status: ["סטטוס", "מצב", "טופל", "status"],
  notes: ["הערות", "הערה", "notes", "note"],
};

/** Auto-guess a mapping from Hebrew (or English) headers. Each column is used at most once. */
export function guessMapping(headers: string[]): Mapping {
  const norm = headers.map(normalizeText);
  const used = new Set<number>();
  const out: Mapping = {};
  // pass 1: exact matches
  for (const f of IMPORT_FIELDS) {
    const syn = SYNONYMS[f].map(normalizeText);
    const idx = norm.findIndex((h, i) => !used.has(i) && h !== "" && syn.includes(h));
    if (idx >= 0) {
      out[f] = idx;
      used.add(idx);
    }
  }
  // pass 2: header contains a (multi-letter) synonym
  for (const f of IMPORT_FIELDS) {
    if (out[f] !== undefined) continue;
    const syn = SYNONYMS[f].map(normalizeText).filter((s) => s.length >= 3);
    const idx = norm.findIndex((h, i) => {
      if (used.has(i) || h === "") return false;
      if (f === "requested" && /התקבל|הוחזר|החזר/.test(h)) return false;
      if (f === "requested" && /חודש|תאריך/.test(h)) return false;
      if (f === "receivedMonth" && !/חודש|תלוש/.test(h)) return false;
      return syn.some((s) => h.includes(s));
    });
    if (idx >= 0) {
      out[f] = idx;
      used.add(idx);
    }
  }
  return out;
}

// ---------------------------------------------------------------- dates

function iso(y: number, m: number, d: number): string | null {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

const fullYear = (y: number) => (y < 100 ? 2000 + y : y);

/** Excel serial number -> ISO date (1900 date system). */
export function excelSerialToIso(n: number): string | null {
  if (!(n > 20000 && n < 80000)) return null;
  const ms = Math.round((n - 25569) * 86400 * 1000);
  return new Date(ms).toISOString().slice(0, 10);
}

export type ParsedDate = { iso: string | null; suspicious: boolean };

export function parseDate(v: unknown, todayIso: string): ParsedDate {
  let result: string | null = null;
  if (typeof v === "number") result = excelSerialToIso(v);
  else if (typeof v === "string") {
    const s = v.trim();
    let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/.exec(s);
    if (m) result = iso(+m[1], +m[2], +m[3]);
    else {
      m = /^(\d{1,2})[./\-](\d{1,2})[./\-](\d{2}|\d{4})$/.exec(s);
      if (m) result = iso(fullYear(+m[3]), +m[2], +m[1]);
    }
  }
  if (!result) return { iso: null, suspicious: false };
  const year = +result.slice(0, 4);
  const thisYear = +todayIso.slice(0, 4);
  const future = result > addDaysIso(todayIso, 31);
  return { iso: result, suspicious: year < 2015 || year > thisYear + 1 || future };
}

export function addDaysIso(isoDate: string, n: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

// ---------------------------------------------------------------- amounts

export type ParsedAmounts = { amounts: number[]; invalid: boolean };

function parseOneAmount(part: string): number | null {
  let s = part.replace(/₪|ש"ח|שח|nis|ils/gi, "").replace(/[\s ]/g, "");
  if (s === "") return null;
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, "");
  else if (/^\d+,\d{1,2}$/.test(s)) s = s.replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(s)) return Number.NaN;
  return Math.round(parseFloat(s) * 100);
}

/** "3447+383" -> [344700, 38300]; "1,234.50" -> [123450]; 450 -> [45000]. Non-positive and garbage parts are dropped (and flagged). */
export function parseAmounts(v: unknown): ParsedAmounts {
  if (v === null || v === undefined || v === "") return { amounts: [], invalid: false };
  if (typeof v === "number") return Number.isFinite(v) && v > 0 ? { amounts: [Math.round(v * 100)], invalid: false } : { amounts: [], invalid: v !== 0 };
  const parts = String(v).split("+");
  const amounts: number[] = [];
  let invalid = false;
  for (const p of parts) {
    const n = parseOneAmount(p);
    if (n === null) continue;
    if (Number.isNaN(n) || n <= 0) invalid = true;
    else amounts.push(n);
  }
  return { amounts, invalid };
}

// ---------------------------------------------------------------- months

const HE_MONTHS: [string, number][] = [
  ["ינואר", 1], ["פברואר", 2], ["מרץ", 3], ["מרס", 3], ["אפריל", 4], ["מאי", 5], ["יוני", 6],
  ["יולי", 7], ["אוגוסט", 8], ["ספטמבר", 9], ["אוקטובר", 10], ["נובמבר", 11], ["דצמבר", 12],
];

/** "11/25", "נובמבר 2025", "מאי ונובמבר 25", a date -> list of first-of-month ISO dates. `fallbackYear` fills a missing year. */
export function parseMonths(v: unknown, fallbackYear: number): string[] {
  if (v === null || v === undefined || v === "") return [];
  if (typeof v === "number") {
    const d = excelSerialToIso(v);
    return d ? [`${d.slice(0, 7)}-01`] : [];
  }
  const s = String(v).trim();
  const full = /^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?/.exec(s);
  if (full && +full[2] >= 1 && +full[2] <= 12) return [`${full[1]}-${String(+full[2]).padStart(2, "0")}-01`];
  const dmy = /^(\d{1,2})[./\-](\d{1,2})[./\-](\d{2}|\d{4})$/.exec(s);
  if (dmy && +dmy[2] >= 1 && +dmy[2] <= 12) return [`${fullYear(+dmy[3])}-${String(+dmy[2]).padStart(2, "0")}-01`];
  const my = /^(\d{1,2})[./\-](\d{2}|\d{4})$/.exec(s);
  if (my && +my[1] >= 1 && +my[1] <= 12) return [`${fullYear(+my[2])}-${String(+my[1]).padStart(2, "0")}-01`];
  const found: number[] = [];
  const text = s.replace(/[,.]/g, " ");
  for (const word of text.split(/\s+/)) {
    const clean = word.replace(/^ו/, "");
    const hit = HE_MONTHS.find(([name]) => word === name || clean === name);
    if (hit) found.push(hit[1]);
  }
  if (found.length === 0) return [];
  const y = /(?:^|\s)(\d{4}|\d{2})(?:\s|$)/.exec(text);
  const year = y ? fullYear(+y[1]) : fallbackYear;
  return [...new Set(found)].map((m) => `${year}-${String(m).padStart(2, "0")}-01`);
}

// ---------------------------------------------------------------- statuses

export function guessStatus(text: string): TargetStatus | null {
  const t = normalizeText(text);
  if (t === "") return null;
  if (/להגיש שוב|הגשה חוזרת|צריך להשלים|השלמה|השלמות/.test(t)) return "needs_completion";
  if (/נדחה|נדחתה|סורב|סירוב|לא אושר/.test(t)) return "rejected";
  if (/טופל|טופלה|שולם|שולמה|התקבל|הוחזר|נסגר|סגור/.test(t)) return "paid";
  if (/בטיפול|בבדיקה|ממתין|מחכה/.test(t)) return "in_review";
  if (/הגשתי|הוגש|הוגשה|נשלח/.test(t)) return "submitted";
  if (/טרם|לא הוגש|להגיש|עדיין לא|חסר/.test(t)) return "not_submitted";
  return null;
}

// ---------------------------------------------------------------- preview rows

export type IssueKind =
  | "missing_date"
  | "suspicious_date"
  | "missing_amount"
  | "requested_from_received"
  | "received_gt_requested"
  | "split_amounts"
  | "status_without_amount"
  | "unknown_month"
  | "amounts_months_mismatch"
  | "missing_provider"
  | "missing_beneficiary"
  | "invalid_amount";

export type RowIssue = { kind: IssueKind; level: "info" | "attention" | "blocking"; messageHe: string };

export type PreviewPayment = { amountAgorot: number; month: string | null };
export type PreviewRow = {
  rowNumber: number;
  date: string | null;
  provider: string;
  beneficiary: string;
  description: string;
  requestedAgorot: number | null;
  payments: PreviewPayment[];
  status: TargetStatus;
  statusText: string;
  notes: string;
  issues: RowIssue[];
  include: boolean;
};

const ISSUE_TEXT: Record<IssueKind, string> = {
  missing_date: "חסר תאריך. אפשר להשלים אותו כאן.",
  suspicious_date: "התאריך נראה חריג (שנה רחוקה או עתיד). כדאי לבדוק ולתקן.",
  missing_amount: "לא מצאנו סכום. אפשר להשלים אותו כאן, או לדלג על השורה.",
  requested_from_received: "לא היה סכום שהתבקש, ולכן לקחנו את הסכום שהתקבל.",
  received_gt_requested: "התקבל יותר ממה שהתבקש. עדכנו את הסכום שהתבקש כך שיתאים למה שהתקבל.",
  split_amounts: "הסכום כלל כמה חלקים (למשל 3447+383). פיצלנו אותו לכמה תשלומים.",
  status_without_amount: "הסטטוס אומר ששולם, אבל אין סכום שהתקבל. ייבוא כ״בטיפול״.",
  unknown_month: "לא ידוע באיזה חודש הכסף נכנס. נשתמש בתאריך השורה.",
  amounts_months_mismatch: "מספר הסכומים לא תואם למספר החודשים. החודש יסומן כלא ידוע.",
  missing_provider: "אין ספק. נשתמש ב״לא צוין״.",
  missing_beneficiary: "אין מוטב. נשתמש בבן המשפחה שבחרת כברירת מחדל.",
  invalid_amount: "חלק מהסכום לא נקרא. בדקו את הערך.",
};

const issue = (kind: IssueKind, level: RowIssue["level"]): RowIssue => ({ kind, level, messageHe: ISSUE_TEXT[kind] });

export const cellText = (c: Cell | undefined): string => (c === null || c === undefined ? "" : String(c).trim());

export type PreviewOptions = {
  todayIso: string;
  /** distinct status text (normalised) -> target, chosen by the user */
  statusMap: Record<string, TargetStatus>;
};

function get(row: Cell[], mapping: Mapping, f: ImportField): Cell {
  const i = mapping[f];
  return i === undefined ? null : (row[i] ?? null);
}

/** Distinct, non-empty status texts in the mapped status column with their guessed targets. */
export function collectStatusTexts(rows: Cell[][], mapping: Mapping): { text: string; key: string; count: number; guess: TargetStatus | null }[] {
  if (mapping.status === undefined) return [];
  const map = new Map<string, { text: string; count: number }>();
  for (const r of rows) {
    const text = cellText(r[mapping.status]);
    if (!text) continue;
    const key = normalizeText(text);
    const cur = map.get(key);
    if (cur) cur.count += 1;
    else map.set(key, { text, count: 1 });
  }
  return [...map.entries()].map(([key, v]) => ({ key, text: v.text, count: v.count, guess: guessStatus(v.text) }));
}

export function buildPreviewRow(row: Cell[], rowNumber: number, mapping: Mapping, opts: PreviewOptions): PreviewRow | null {
  if (row.every((c) => cellText(c) === "")) return null;
  const issues: RowIssue[] = [];
  const thisYear = +opts.todayIso.slice(0, 4);

  const d = parseDate(get(row, mapping, "date"), opts.todayIso);
  if (!d.iso) issues.push(issue("missing_date", "blocking"));
  else if (d.suspicious) issues.push(issue("suspicious_date", "attention"));

  const provider = cellText(get(row, mapping, "provider"));
  if (!provider) issues.push(issue("missing_provider", "info"));
  const beneficiary = cellText(get(row, mapping, "beneficiary"));
  if (!beneficiary) issues.push(issue("missing_beneficiary", "info"));

  const req = parseAmounts(get(row, mapping, "requested"));
  const rec = parseAmounts(get(row, mapping, "received"));
  if (req.invalid || rec.invalid) issues.push(issue("invalid_amount", "attention"));
  if (rec.amounts.length > 1) issues.push(issue("split_amounts", "info"));
  if (req.amounts.length > 1) issues.push(issue("split_amounts", "info"));

  const receivedTotal = rec.amounts.reduce((a, b) => a + b, 0);
  let requested: number | null = req.amounts.length > 0 ? req.amounts.reduce((a, b) => a + b, 0) : null;
  if (requested === null && receivedTotal > 0) {
    requested = receivedTotal;
    issues.push(issue("requested_from_received", "info"));
  } else if (requested !== null && receivedTotal > requested) {
    requested = receivedTotal;
    issues.push(issue("received_gt_requested", "attention"));
  }
  if (requested === null) issues.push(issue("missing_amount", "blocking"));

  const fallbackYear = d.iso ? +d.iso.slice(0, 4) : thisYear;
  const months = parseMonths(get(row, mapping, "receivedMonth"), fallbackYear);
  const payments: PreviewPayment[] = [];
  if (rec.amounts.length > 0) {
    if (months.length === 0) {
      issues.push(issue("unknown_month", "attention"));
      for (const a of rec.amounts) payments.push({ amountAgorot: a, month: null });
    } else if (months.length === rec.amounts.length) rec.amounts.forEach((a, i) => payments.push({ amountAgorot: a, month: months[i] }));
    else if (months.length === 1) for (const a of rec.amounts) payments.push({ amountAgorot: a, month: months[0] });
    else {
      issues.push(issue("amounts_months_mismatch", "attention"));
      for (const a of rec.amounts) payments.push({ amountAgorot: a, month: null });
    }
  }

  const statusText = cellText(get(row, mapping, "status"));
  const key = normalizeText(statusText);
  let status: TargetStatus = (key && (opts.statusMap[key] ?? guessStatus(statusText))) || (receivedTotal > 0 ? "paid" : "not_submitted");
  if (status === "paid" && payments.length === 0) {
    status = "in_review";
    issues.push(issue("status_without_amount", "attention"));
  }

  return {
    rowNumber,
    date: d.iso,
    provider,
    beneficiary,
    description: cellText(get(row, mapping, "description")),
    requestedAgorot: requested,
    payments,
    status,
    statusText,
    notes: cellText(get(row, mapping, "notes")),
    issues,
    include: !issues.some((i) => i.level === "blocking"),
  };
}

export function buildPreview(rows: Cell[][], firstRowNumber: number, mapping: Mapping, opts: PreviewOptions): PreviewRow[] {
  const out: PreviewRow[] = [];
  rows.forEach((r, i) => {
    const p = buildPreviewRow(r, firstRowNumber + i, mapping, opts);
    if (p) out.push(p);
  });
  return out;
}

/** After the user edits date/amount in the preview: drop resolved blocking issues. */
export function isRowImportable(r: PreviewRow): boolean {
  return r.include && r.date !== null && r.requestedAgorot !== null && r.requestedAgorot > 0;
}

export type PreviewSummary = { total: number; importable: number; attention: number; blocked: number; payments: number };
export function summarizePreview(rows: PreviewRow[]): PreviewSummary {
  return {
    total: rows.length,
    importable: rows.filter(isRowImportable).length,
    attention: rows.filter((r) => r.issues.some((i) => i.level === "attention")).length,
    blocked: rows.filter((r) => r.date === null || r.requestedAgorot === null).length,
    payments: rows.filter(isRowImportable).reduce((n, r) => n + r.payments.length, 0),
  };
}
