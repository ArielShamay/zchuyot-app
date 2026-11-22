/**
 * Pure text -> payslip structure. No I/O. Designed for robustness because no real sample exists.
 *
 * ASSUMPTIONS (documented, see also README of this module in the final report):
 *  1. A payslip row has: a 3-4 digit code, a Hebrew description, a "current" amount and a "difference" amount.
 *     Rows with a single amount are treated as current with diff 0.
 *  2. Amounts carry two decimals ("1,234.56"); the code is an integer without decimals. This is what separates
 *     them without needing column geometry.
 *  3. Text extraction may yield LOGICAL order (code first: `001 תגמול 1,234.56 0.00`) or VISUAL/reversed order
 *     (code last: `0.00 1,234.56 לומגת 001`), possibly with the Hebrew letters themselves reversed. Both are handled:
 *     the code position tells the direction, and Hebrew labels are re-oriented with a keyword/final-letter heuristic.
 *  4. Negatives may be written `-123.45`, `123.45-` (common in Israeli payroll), `(123.45)` or with U+2212.
 *  5. The bank line contains "העברה" and "בנק" (any order/orientation) and its first amount is the net transfer.
 *  6. Month appears as MM/YYYY (or YYYY/MM when reversed), ideally next to "חודש"; Hebrew month names + year also work.
 */

export type PayslipLine = { code: string; label: string; current_agorot: number; diff_agorot: number };

export type TextParse = {
  month?: string;
  lines: PayslipLine[];
  bank_transfer_agorot?: number;
  confidence: number;
  orientation: "logical" | "visual" | "mixed" | "unknown";
};

export const KNOWN_PAYSLIP_CODES = ["001", "007", "008", "009", "015", "251", "252", "253", "444"];

const BIDI = /[‎‏‪-‮⁦-⁩﻿]/g;
const MINUS = /[−–‒‐‑]/g;

export function cleanLine(s: string): string {
  return s.replace(BIDI, "").replace(MINUS, "-").replace(/[₪ \t]/g, " ").replace(/\s+/g, " ").trim();
}

const AMOUNT_RE = /^\(?-?(\d{1,3}(?:,\d{3})+|\d+)\.(\d{1,2})-?\)?$/;

/** "1,234.56" "-12.30" "12.30-" "(12.30)" -> agorot (integer math, no float). Null if not an amount token. */
export function parseAmountToken(tok: string): number | null {
  const t = tok.replace(MINUS, "-");
  const m = AMOUNT_RE.exec(t);
  if (!m) return null;
  const neg = t.startsWith("-") || t.endsWith("-") || t.startsWith("(-") || (t.startsWith("(") && t.endsWith(")"));
  const whole = Number(m[1]!.replace(/,/g, ""));
  const frac = Number(m[2]!.padEnd(2, "0"));
  const v = whole * 100 + frac;
  if (!Number.isSafeInteger(v)) return null;
  return neg && v !== 0 ? -v : v;
}

const HEB = /[֐-׿]/;
const FINALS = new Set("ךםןףץ");
const KEYWORDS = [
  "תגמול", "נצרך", "העברה", "בנק", "הפרשים", "הפרש", "שכר", "קצבה", "תוספת", "ניכוי", "מס", "הכנסה", "ביטוח",
  "לאומי", "בריאות", "החזר", "מענק", "סה״כ", 'סה"כ', "נטו", "ברוטו", "שיקום", "נכות", "תשלום", "חודש", "גמלה",
];

const rev = (s: string) => [...s].reverse().join("");

function orientationScore(s: string): number {
  let score = 0;
  for (const k of KEYWORDS) if (s.includes(k)) score += 3;
  for (const w of s.split(" ")) {
    if (!HEB.test(w)) continue;
    if (FINALS.has(w[0]!)) score -= 2; // a word cannot start with a final-form letter
    if (FINALS.has(w[w.length - 1]!)) score += 1;
  }
  return score;
}

/** Pick the most plausible reading of a Hebrew label among: as-is, chars reversed, words reversed, both. */
export function fixHebrewOrder(label: string): string {
  if (!HEB.test(label)) return label;
  const words = label.split(" ");
  const cands = [label, rev(label), words.slice().reverse().join(" "), words.map(rev).reverse().join(" ")];
  let best = cands[0]!;
  let bestScore = orientationScore(best);
  for (const c of cands.slice(1)) {
    const sc = orientationScore(c);
    if (sc > bestScore) {
      best = c;
      bestScore = sc;
    }
  }
  return best;
}

function isCodeToken(t: string): boolean {
  return /^\d{3,4}$/.test(t);
}

function isBankLine(label: string): boolean {
  const variants = [label, rev(label)];
  return variants.some((v) => v.includes("העברה") && v.includes("בנק"));
}

type Orientation = "logical" | "visual";

/** Parse one cleaned line. Returns null when it does not look like a payslip row. */
function parseRow(line: string): { row: PayslipLine; bank: boolean; orientation: Orientation } | null {
  const toks = line.split(" ").filter(Boolean);
  if (toks.length < 2) return null;
  let orientation: Orientation;
  let code: string;
  let rest: string[];
  if (isCodeToken(toks[0]!)) {
    orientation = "logical";
    code = toks[0]!;
    rest = toks.slice(1);
  } else if (isCodeToken(toks[toks.length - 1]!)) {
    orientation = "visual";
    code = toks[toks.length - 1]!;
    rest = toks.slice(0, -1);
  } else {
    return null;
  }
  const amounts: number[] = [];
  const labelToks: string[] = [];
  for (const t of rest) {
    const a = parseAmountToken(t);
    if (a !== null) amounts.push(a);
    else labelToks.push(t);
  }
  if (amounts.length === 0) return null;
  const label = fixHebrewOrder(labelToks.join(" ").replace(/[|:]/g, " ").replace(/\s+/g, " ").trim());
  const ordered = orientation === "visual" ? amounts.slice().reverse() : amounts;
  return {
    row: { code, label, current_agorot: ordered[0]!, diff_agorot: ordered[1] ?? 0 },
    bank: isBankLine(labelToks.join(" ")),
    orientation,
  };
}

/** Bank line may lack a code ("העברה לבנק 12,345.67"): detect by label alone. */
function parseBankOnly(line: string): number | null {
  const toks = line.split(" ").filter(Boolean);
  const labelToks = toks.filter((t) => parseAmountToken(t) === null);
  if (!isBankLine(labelToks.join(" "))) return null;
  const amounts = toks.map(parseAmountToken).filter((a): a is number => a !== null);
  if (amounts.length === 0) return null;
  // Logical order: label then amount(s); visual: amount(s) then label. The net amount is the first in reading
  // direction of the label; with a single amount both agree. With several, prefer the largest magnitude.
  return amounts.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a));
}

const MONTH_NAMES: Record<string, number> = {
  ינואר: 1, פברואר: 2, מרץ: 3, מרס: 3, אפריל: 4, מאי: 5, יוני: 6, יולי: 7, אוגוסט: 8, ספטמבר: 9, אוקטובר: 10, נובמבר: 11, דצמבר: 12,
};

export function detectMonth(text: string): string | undefined {
  const t = text.replace(BIDI, "");
  // (?<!\d[/.\-]) skips the tail of a full dd/mm/yyyy date (e.g. the issue date), which is not the payslip month.
  const re = /(?<!\d[/.\-])(?<!\d)(?:(0?[1-9]|1[0-2])\s*[/.\-]\s*(20\d{2})|(20\d{2})\s*[/.\-]\s*(0?[1-9]|1[0-2]))(?!\d)/g;
  const found: { iso: string; index: number }[] = [];
  for (const m of t.matchAll(re)) {
    const month = Number(m[1] ?? m[4]);
    const year = Number(m[2] ?? m[3]);
    found.push({ iso: `${year}-${String(month).padStart(2, "0")}`, index: m.index ?? 0 });
  }
  for (const f of found) {
    const ctx = t.slice(Math.max(0, f.index - 25), f.index + 25);
    if (ctx.includes("חודש") || ctx.includes(rev("חודש"))) return f.iso;
  }
  if (found.length) return found[0]!.iso;
  for (const [name, n] of Object.entries(MONTH_NAMES)) {
    for (const variant of [name, rev(name)]) {
      const m = new RegExp(`${variant}\\s*(20\\d{2})|(20\\d{2})\\s*${variant}`).exec(t);
      if (m) return `${m[1] ?? m[2]}-${String(n).padStart(2, "0")}`;
    }
  }
  return undefined;
}

/** Fallback for layouts where every cell is on its own line: group tokens around KNOWN codes only. */
function parseTokenStream(lines: string[]): { lines: PayslipLine[]; orientation: Orientation } | null {
  const toks = lines.flatMap((l) => l.split(" ")).filter(Boolean);
  const known = new Set(KNOWN_PAYSLIP_CODES);
  const idx = toks.map((t, i) => (known.has(t) ? i : -1)).filter((i) => i >= 0);
  if (idx.length === 0) return null;
  const build = (orientation: Orientation) => {
    const out: PayslipLine[] = [];
    idx.forEach((ci, n) => {
      const from = orientation === "logical" ? ci + 1 : (idx[n - 1] ?? -1) + 1;
      const to = orientation === "logical" ? (idx[n + 1] ?? toks.length) : ci;
      const seg = toks.slice(from, to);
      const amounts = seg.map(parseAmountToken).filter((a): a is number => a !== null);
      if (!amounts.length) return;
      const ordered = orientation === "visual" ? amounts.reverse() : amounts;
      const label = fixHebrewOrder(seg.filter((t) => parseAmountToken(t) === null).join(" "));
      out.push({ code: toks[ci]!, label, current_agorot: ordered[0]!, diff_agorot: ordered[1] ?? 0 });
    });
    return out;
  };
  const logical = build("logical");
  const visual = build("visual");
  return visual.length > logical.length
    ? { lines: visual, orientation: "visual" }
    : { lines: logical, orientation: "logical" };
}

export function parsePayslipText(text: string, knownCodes: readonly string[] = KNOWN_PAYSLIP_CODES): TextParse {
  const cleaned = text.split(/\r?\n/).map(cleanLine).filter(Boolean);
  if (cleaned.join("").length < 20) return { lines: [], confidence: 0, orientation: "unknown" };

  const lines: PayslipLine[] = [];
  let bank: number | undefined;
  let logicalN = 0;
  let visualN = 0;

  for (const l of cleaned) {
    const r = parseRow(l);
    if (r) {
      if (r.bank) {
        bank ??= r.row.current_agorot;
        continue;
      }
      lines.push(r.row);
      if (r.orientation === "logical") logicalN++;
      else visualN++;
      continue;
    }
    const b = parseBankOnly(l);
    if (b !== null) bank ??= b;
  }

  let orientation: TextParse["orientation"] =
    logicalN && visualN ? "mixed" : logicalN ? "logical" : visualN ? "visual" : "unknown";

  if (lines.length === 0) {
    const s = parseTokenStream(cleaned);
    if (s) {
      lines.push(...s.lines);
      orientation = s.lines.length ? s.orientation : "unknown";
    }
  }

  // Merge duplicate codes only if identical rows (page repeated); different rows with the same code are kept.
  const seen = new Set<string>();
  const unique = lines.filter((l) => {
    const k = `${l.code}|${l.current_agorot}|${l.diff_agorot}|${l.label}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });

  const month = detectMonth(cleaned.join("\n"));
  const known = new Set(knownCodes);
  const knownFrac = unique.length ? unique.filter((l) => known.has(l.code)).length / unique.length : 0;
  let confidence = 0;
  if (unique.length) {
    confidence = 0.35 + 0.3 * knownFrac;
    if (bank !== undefined) confidence += 0.2;
    if (month) confidence += 0.1;
    if (unique.length >= 2) confidence += 0.05;
    if (orientation === "mixed") confidence -= 0.15;
  }
  confidence = Math.round(Math.min(1, Math.max(0, confidence)) * 100) / 100;

  return { month, lines: unique, bank_transfer_agorot: bank, confidence, orientation };
}
