import { format as dfFormat, startOfDay, differenceInCalendarDays } from "date-fns";
import { he } from "date-fns/locale";

/**
 * Formatting helpers for the Hebrew UI. Pure (no React), safe on server and client.
 * Money is ALWAYS handled as integer agorot (1/100 shekel) and only converted for display.
 */

// ---------- money ----------

export function agorotToShekels(agorot: number): number {
  return agorot / 100;
}

/** Rounds to the nearest agora (avoids float noise such as 1.1*100 = 110.00000000000001). */
export function shekelsToAgorot(shekels: number): number {
  return Math.round(Math.round(shekels * 1e6) / 1e4);
}

export type MoneyFormatOptions = {
  /** "auto": show agorot only when non-zero (1,524 ₪ / 1,707.18 ₪). */
  fraction?: "auto" | "always" | "never";
  /** Prefix positive amounts with "+" (negative always get "-"). */
  sign?: boolean;
};

const nf = (min: number, max: number, signDisplay: "auto" | "exceptZero") =>
  new Intl.NumberFormat("he-IL", {
    style: "currency",
    currency: "ILS",
    minimumFractionDigits: min,
    maximumFractionDigits: max,
    signDisplay,
  });

export function formatMoney(agorot: number, opts: MoneyFormatOptions = {}): string {
  const { fraction = "auto", sign = false } = opts;
  const rounded = Math.round(agorot);
  const hasFraction = rounded % 100 !== 0;
  const [min, max] =
    fraction === "always" ? [2, 2] : fraction === "never" ? [0, 0] : hasFraction ? [2, 2] : [0, 0];
  return nf(min, max, sign ? "exceptZero" : "auto").format(rounded / 100);
}

/**
 * Parses what a person typed into a shekel amount. Accepts "1,524", "1524.50", "387,5", "₪ 1,200".
 * Returns null for empty / unparseable input.
 */
export function parseShekels(input: string): number | null {
  const cleaned = input.replace(/[^\d.,]/g, "");
  if (!/\d/.test(cleaned)) return null;
  const lastDot = cleaned.lastIndexOf(".");
  const lastComma = cleaned.lastIndexOf(",");
  const lastSep = Math.max(lastDot, lastComma);
  let intPart = cleaned;
  let fracPart = "";
  if (lastSep >= 0) {
    const tail = cleaned.slice(lastSep + 1);
    const hasBoth = lastDot >= 0 && lastComma >= 0;
    const sepCount = cleaned.split(cleaned[lastSep]).length - 1;
    // A single separator followed by 1-2 digits is a decimal point; otherwise it is a thousands separator.
    const isDecimal = hasBoth ? true : sepCount === 1 && tail.length >= 1 && tail.length <= 2;
    if (isDecimal) {
      intPart = cleaned.slice(0, lastSep);
      fracPart = tail;
    }
  }
  const digits = intPart.replace(/[.,]/g, "");
  const n = Number(`${digits || "0"}.${fracPart || "0"}`);
  return Number.isFinite(n) ? n : null;
}

// ---------- dates ----------

export type DateLike = Date | string | number;

/** "yyyy-MM-dd" is parsed as a LOCAL calendar date (never shifted by timezone). */
export function toDate(value: DateLike): Date {
  if (value instanceof Date) return new Date(value.getTime());
  if (typeof value === "string") {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    const ym = /^(\d{4})-(\d{2})$/.exec(value);
    if (ym) return new Date(Number(ym[1]), Number(ym[2]) - 1, 1);
  }
  return new Date(value);
}

export function isValidDate(d: Date): boolean {
  return !Number.isNaN(d.getTime());
}

export type DateStyle = "numeric" | "long";

/** "18.11.2026" (default, product spec) or "18 בנובמבר 2026". */
export function formatDate(value: DateLike, style: DateStyle = "numeric"): string {
  const d = toDate(value);
  if (!isValidDate(d)) return "";
  return style === "long" ? dfFormat(d, "d בMMMM yyyy", { locale: he }) : dfFormat(d, "dd.MM.yyyy");
}

const IL_TZ = "Asia/Jerusalem";
const ilDay = new Intl.DateTimeFormat("en-GB", { timeZone: IL_TZ, day: "2-digit", month: "2-digit", year: "numeric" });
const ilTime = new Intl.DateTimeFormat("en-GB", { timeZone: IL_TZ, hour: "2-digit", minute: "2-digit", hour12: false });

/** "25.11.2026 · 14:32" in Israel time (independent of the server's time zone). */
export function formatDateTime(value: Date | string | number): string {
  const d = value instanceof Date ? value : new Date(value);
  if (!isValidDate(d)) return "";
  return `${ilDay.format(d).replace(/\//g, ".")} · ${ilTime.format(d)}`;
}

/**
 * True when a stored moment carries a real time of day. Older records (and actions dated in the past) were saved at a
 * round placeholder hour, whose minutes / seconds / milliseconds are all zero; those show the date only.
 */
export function hasRealTime(d: Date): boolean {
  return !(d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0 && d.getUTCMilliseconds() === 0);
}

/** Date and time when the time is real, otherwise the date only. */
export function formatMoment(value: Date | string | number): string {
  const d = value instanceof Date ? value : new Date(value);
  if (!isValidDate(d)) return "";
  return hasRealTime(d) ? formatDateTime(d) : ilDay.format(d).replace(/\//g, ".");
}

/** "ספטמבר 2026". Accepts a Date or "2026-09". */
export function formatMonth(value: DateLike): string {
  const d = toDate(value);
  if (!isValidDate(d)) return "";
  return dfFormat(d, "LLLL yyyy", { locale: he });
}

/** Local ISO date "yyyy-MM-dd". */
export function toISODate(d: Date): string {
  return dfFormat(d, "yyyy-MM-dd");
}

/** Parses "dd.mm.yyyy" (also / or -) to a valid local Date, else null. */
export function parseDisplayDate(text: string): Date | null {
  const m = /^\s*(\d{1,2})[./-](\d{1,2})[./-](\d{4})\s*$/.exec(text);
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(y, mo - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== mo - 1 || date.getDate() !== d) return null;
  return date;
}

/** Whole calendar days from `now` to `date` (positive = in the future). */
export function relativeDays(date: DateLike, now: DateLike = new Date()): number {
  return differenceInCalendarDays(startOfDay(toDate(date)), startOfDay(toDate(now)));
}

/** "היום", "מחר", "בעוד יומיים", "בעוד 7 ימים", "אתמול", "לפני 3 ימים". */
export function formatRelativeDays(date: DateLike, now: DateLike = new Date()): string {
  const n = relativeDays(date, now);
  if (n === 0) return "היום";
  if (n === 1) return "מחר";
  if (n === -1) return "אתמול";
  if (n === 2) return "בעוד יומיים";
  if (n === -2) return "לפני יומיים";
  return n > 0 ? `בעוד ${n} ימים` : `לפני ${Math.abs(n)} ימים`;
}

// ---------- plurals ----------

export type PluralForms = {
  /** Exactly one, e.g. "מפגש אחד". */
  one: string;
  /** Noun for 2+ (and 0), e.g. "מפגשים" -> "2 מפגשים". */
  many: string;
  /** Optional special dual form, e.g. "יומיים". */
  two?: string;
  /** Optional text for zero, e.g. "אין מפגשים". */
  zero?: string;
};

export function pluralize(count: number, forms: PluralForms): string {
  const n = Math.abs(count);
  if (n === 0 && forms.zero) return forms.zero;
  if (n === 1) return forms.one;
  if (n === 2 && forms.two) return forms.two;
  return `${new Intl.NumberFormat("he-IL").format(count)} ${forms.many}`;
}

export const plurals = {
  sessions: { one: "מפגש אחד", many: "מפגשים" },
  receipts: { one: "קבלה אחת", many: "קבלות" },
  claims: { one: "בקשה אחת", many: "בקשות" },
  days: { one: "יום אחד", two: "יומיים", many: "ימים" },
  months: { one: "חודש אחד", two: "חודשיים", many: "חודשים" },
  documents: { one: "מסמך אחד", many: "מסמכים" },
  tasks: { one: "משימה אחת", many: "משימות" },
  payments: { one: "תשלום אחד", many: "תשלומים" },
} satisfies Record<string, PluralForms>;

export const formatSessions = (n: number) => pluralize(n, plurals.sessions);
export const formatReceipts = (n: number) => pluralize(n, plurals.receipts);
export const formatDays = (n: number) => pluralize(n, plurals.days);

/** Whole percentage 0..100 clamped (for progress bars). */
export function percentOf(used: number, cap: number): number {
  if (!(cap > 0)) return 0;
  return Math.max(0, Math.min(100, Math.round((used / cap) * 100)));
}
